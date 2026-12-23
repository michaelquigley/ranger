package server

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/config"
)

func writeV2File(t *testing.T, root, relative, data string) {
	t.Helper()
	path := filepath.Join(root, relative)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
		t.Fatal(err)
	}
}

const metadataRel = "docs/future/.ranger/metadata.yaml"

// vocabularyJSON is the vocabulary as the wire carries it, so an undeclared
// tags list (absent) and a declared empty one ([]) stay distinct.
func vocabularyJSON(t *testing.T, item *api.V2Item) string {
	t.Helper()
	raw, err := item.Vocabulary.MarshalJSON()
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// two projects on one server each read by their own declarations, fresh each
// time: the item, its filters, completion and a save.
func TestV2VocabularyIsEachProjectsOwn(t *testing.T) {
	ctx := context.Background()
	list, single := t.TempDir(), t.TempDir()
	const path = "docs/future/probe/index.md"
	const front = "---\ntitle: probe\nstate: inbox\ncreated: 2026-12-02\n"
	for _, root := range []string{list, single} {
		writeV2File(t, root, "docs/future/.ranger/version.yaml", "version: 2\n")
		writeV2File(t, root, "docs/future/.ranger/filters.yaml", "filters:\n  UI: 'subsystem:ui'\n")
	}
	writeV2File(t, list, path, front+"subsystem: [ui, cli]\n---\nbody\n")
	writeV2File(t, single, path, front+"subsystem: ui\n---\nbody\n")
	client := v2FixtureClient(t, config.ProjectRef{Root: list, Name: "list"}, config.ProjectRef{Root: single, Name: "single"})
	if got := vocabularyJSON(t, readV2Item(t, client, "list", "probe")); got != `{"slots":[],"problems":[]}` {
		t.Errorf("no files = %s", got)
	}
	if entry := readV2Project(t, client, "list").SavedFilters.Entries[0]; !strings.Contains(entry.Error.Value.Message, "subsystem is not a field") {
		t.Errorf("a saved filter over an undeclared slot = %+v", entry)
	}

	writeV2File(t, list, metadataRel, "tags: []\nslots: {subsystem: {many: [ui, server]}}\n")
	writeV2File(t, single, metadataRel, "slots: {subsystem: {one: [daemon]}}\n")
	for _, tt := range []struct {
		project, vocabulary string
		values              []string
		terms, clear        string
	}{
		{"list", `{"tags":[],"slots":[{"name":"subsystem","many":true,"values":["ui","server"]}],"problems":[]}`,
			[]string{"ui", "cli"}, "subsystem:cli subsystem:server subsystem:ui", "many"},
		{"single", `{"slots":[{"name":"subsystem","many":false,"values":["daemon"]}],"problems":[]}`,
			[]string{"ui"}, "subsystem:daemon subsystem:ui", "one"},
	} {
		t.Run(tt.project, func(t *testing.T) {
			item := readV2Item(t, client, tt.project, "probe")
			if got := vocabularyJSON(t, item); got != tt.vocabulary || !slices.Equal(item.Summary.Slots["subsystem"], tt.values) || len(item.FieldDiagnostics) != 0 {
				t.Errorf("item = %s, %+v", got, item.Summary.Slots)
			}
			res, err := client.GetV2Project(ctx, api.GetV2ProjectParams{Project: tt.project, Filter: api.NewOptString("subsystem:ui")})
			project, ok := res.(*api.V2Project)
			if err != nil || !ok || !slices.Equal(project.Filter.Value.Matches, []string{"probe"}) || project.SavedFilters.Entries[0].Error.Set {
				t.Fatalf("filtered = %#v, %v", res, err)
			}
			terms := slices.DeleteFunc(project.Terms, func(term string) bool { return !strings.HasPrefix(term, "subsystem:") })
			if got := strings.Join(terms, " "); got != tt.terms {
				t.Errorf("terms = %s, want %s", got, tt.terms)
			}
			// a clear in the other project's shape is refused, and in its own
			// takes the line away.
			save := func(shape string) (api.PatchV2FieldsRes, error) {
				req := &api.PatchV2FieldsReq{ExpectedHash: item.Hash}
				if shape == "many" {
					req.Many = api.NewOptPatchV2FieldsReqMany(api.PatchV2FieldsReqMany{"subsystem": {}})
				} else {
					req.One = api.NewOptPatchV2FieldsReqOne(api.PatchV2FieldsReqOne{"subsystem": ""})
				}
				return client.PatchV2Fields(ctx, req, api.PatchV2FieldsParams{Project: tt.project, Slug: "probe"})
			}
			other := map[string]string{"one": "many", "many": "one"}[tt.clear]
			refused, err := save(other)
			if r, ok := refused.(*api.PatchV2FieldsBadRequest); err != nil || !ok || !strings.Contains(r.Message, "declares it the other way") {
				t.Errorf("clearing as %s = %#v, %v", other, refused, err)
			}
			if saved, err := save(tt.clear); err != nil {
				t.Errorf("clearing as %s = %#v, %v", tt.clear, saved, err)
			}
			if got := readV2Item(t, client, tt.project, "probe").Content; got != front+"---\nbody\n" {
				t.Errorf("cleared =\n%s", got)
			}
		})
	}
}

// a broken file names itself and declares nothing, and the item and the
// project stay readable and editable.
func TestV2BrokenVocabularyStaysLocal(t *testing.T) {
	root := copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"})
	const fullscreen = "fullscreen-in-the-client"
	writeV2File(t, root, metadataRel, "tags: [spike]\nslots: {subsystem: {one: [], one: []}}\n")
	item := readV2Item(t, client, "screen", fullscreen)
	v := item.Vocabulary
	if len(v.Problems) != 1 || !strings.Contains(v.Problems[0], filepath.Join(root, metadataRel)) || v.Tags != nil || len(v.Slots) != 0 {
		t.Fatalf("vocabulary = %+v", v)
	}
	if item.Document.Set || len(item.FieldDiagnostics) != 0 || len(readV2Project(t, client, "screen").Flags) != 0 {
		t.Errorf("a vocabulary problem reached the item: %+v", item)
	}
	res, err := client.PatchV2Fields(context.Background(), &api.PatchV2FieldsReq{ExpectedHash: item.Hash, Tags: []string{"spike"}},
		api.PatchV2FieldsParams{Project: "screen", Slug: fullscreen})
	if _, ok := res.(*api.V2Project); !ok || err != nil {
		t.Errorf("saving tags = %#v, %v", res, err)
	}
}

// the detail read tells a frontmatter that cannot be read as a mapping
// from one malformed field, and keeps content and hash for raw repair.
func TestV2DocumentAndFieldDiagnosticsOverHTTP(t *testing.T) {
	root := copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"})
	writeV2File(t, root, metadataRel, "slots: {subsystem: {many: []}, milestone: {one: []}}\n")
	const head = "---\ntitle: probe\nstate: inbox\ncreated: 2026-12-02\n"
	for _, tt := range []struct {
		name, raw string
		reason    api.V2DocumentDiagnosticReason
	}{
		{"broken fences", "---\ntitle: probe\n", api.V2DocumentDiagnosticReasonFence},
		{"invalid YAML", "---\ntitle: [probe\n---\n", api.V2DocumentDiagnosticReasonSyntax},
		{"sequence root", "---\n- probe\n---\n", api.V2DocumentDiagnosticReasonNotMapping},
		{"an alias", head + "tags: *missing\n---\n", api.V2DocumentDiagnosticReasonAlias},
	} {
		t.Run(tt.name, func(t *testing.T) {
			writeV2File(t, root, "docs/future/probe/index.md", tt.raw)
			item := readV2Item(t, client, "screen", "probe")
			if !item.Document.Set || item.Document.Value.Reason != tt.reason || !strings.HasPrefix(item.Document.Value.Message, "index.md: ") ||
				item.Content != tt.raw || item.Hash == "" || len(item.FieldDiagnostics) != 0 {
				t.Errorf("item = %+v", item)
			}
		})
	}

	for _, tt := range []struct {
		name, front string
		want        []api.V2FieldDiagnostic
	}{
		{"absent subsystem", "milestone: v0.1.x\n", nil},
		{"a string for a list", "subsystem: ui\n", []api.V2FieldDiagnostic{{Field: "subsystem", Source: "subsystem: ui"}}},
		{"malformed list beside a readable milestone", "tags: {a: b}\nmilestone: v0.1.x\n",
			[]api.V2FieldDiagnostic{{Field: "tags", Source: "tags: {a: b}"}}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			writeV2File(t, root, "docs/future/probe/index.md", head+tt.front+"---\n")
			item := readV2Item(t, client, "screen", "probe")
			if item.Document.Set || len(item.FieldDiagnostics) != len(tt.want) {
				t.Fatalf("item = %+v", item)
			}
			for i, want := range tt.want {
				if got := item.FieldDiagnostics[i]; got.Field != want.Field || got.Source != want.Source || got.Message == "" {
					t.Errorf("field = %+v, want %+v", got, want)
				}
			}
			if strings.Contains(tt.front, "milestone") && !slices.Equal(item.Summary.Slots["milestone"], []string{"v0.1.x"}) {
				t.Errorf("slots = %+v", item.Summary.Slots)
			}
			if len(tt.want) > 0 && !slices.ContainsFunc(item.Summary.Flags, func(f api.V2Flag) bool { return f.Kind == api.V2FlagKindMalformed }) {
				t.Errorf("the malformed flag is gone: %+v", item.Summary.Flags)
			}
		})
	}

	line := "{title: probe, state: inbox, created: 2026-12-02, subsystem: ui, milestone: v0.1.x}"
	writeV2File(t, root, "docs/future/probe/index.md", "---\n"+line+"\n---\n")
	item := readV2Item(t, client, "screen", "probe")
	if len(item.FieldDiagnostics) != 1 || item.FieldDiagnostics[0].Field != "subsystem" ||
		item.FieldDiagnostics[0].Source != line || !slices.Equal(item.Summary.Slots["milestone"], []string{"v0.1.x"}) {
		t.Errorf("flow mapping = %+v", item)
	}
}

// through the raw endpoint: a proposal still holding an alias is refused
// by name with the file untouched, and a literal value repairs it.
func TestV2RawSaveRepairsAnAlias(t *testing.T) {
	ctx := context.Background()
	root := copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"})
	const path = "docs/future/probe/index.md"
	original := "---\ntitle: probe\nstate: inbox\ncreated: 2026-12-02\nx-pool: &pool [spike]\ntags: *pool\n---\n\nprose\n"
	writeV2File(t, root, path, original)
	item := readV2Item(t, client, "screen", "probe")
	save := func(content string) (api.SaveV2ContentRes, error) {
		return client.SaveV2Content(ctx, &api.SaveV2ContentReq{Content: content, ExpectedHash: item.Hash},
			api.SaveV2ContentParams{Project: "screen", Slug: "probe"})
	}

	proposal := strings.Replace(original, "x-pool: &pool [spike]\ntags: *pool", "tags: *missing", 1)
	res, err := save(proposal)
	if refusal, ok := res.(*api.SaveV2ContentBadRequest); err != nil || !ok || !strings.Contains(refusal.Message, "*missing") {
		t.Fatalf("aliased proposal = %#v, %v", res, err)
	}
	if raw, _ := os.ReadFile(filepath.Join(root, path)); string(raw) != original {
		t.Fatalf("refusal touched the file:\n%s", raw)
	}

	res, err = save(strings.Replace(proposal, "tags: *missing", "tags: [spike]", 1))
	if _, ok := res.(*api.V2Project); err != nil || !ok {
		t.Fatalf("repair = %#v, %v", res, err)
	}
	if repaired := readV2Item(t, client, "screen", "probe"); repaired.Document.Set || !slices.Equal(repaired.Summary.Tags, []string{"spike"}) {
		t.Errorf("repaired item = %+v", repaired)
	}
}
