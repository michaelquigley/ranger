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

// suggestionsJSON is the suggestions object as the wire carries it, so an
// undeclared list (absent) and a declared empty one ([]) stay distinct.
func suggestionsJSON(t *testing.T, s api.V2Suggestions) string {
	t.Helper()
	raw, err := s.MarshalJSON()
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// the vocabulary rides on the item detail read, fresh each time, per
// project; a broken file names itself and offers nothing, and the item
// stays readable and editable.
func TestV2SuggestionsOnItemDetail(t *testing.T) {
	ctx := context.Background()
	screen, baab := copyRehearsal(t, "screeningroom"), copyRehearsal(t, "baab")
	client := v2FixtureClient(t, config.ProjectRef{Root: screen, Name: "screen"}, config.ProjectRef{Root: baab, Name: "baab"})
	const fullscreen, score = "fullscreen-in-the-client", "agent-mcp-score-creation-from-a-local-file"
	read := func() *api.V2Item { return readV2Item(t, client, "screen", fullscreen) }

	if got := suggestionsJSON(t, read().Suggestions); got != `{}` {
		t.Errorf("missing file = %s", got)
	}

	writeV2File(t, screen, metadataRel, "subsystems: [ui, cli]\ntags: []\n")
	writeV2File(t, baab, metadataRel, "milestones: [v0.1.x]\n")
	if got := suggestionsJSON(t, read().Suggestions); got != `{"tags":[],"subsystems":["ui","cli"]}` {
		t.Errorf("partial with an empty list = %s", got)
	}
	if got := suggestionsJSON(t, readV2Item(t, client, "baab", score).Suggestions); got != `{"milestones":["v0.1.x"]}` {
		t.Errorf("the second project = %s", got)
	}
	writeV2File(t, screen, metadataRel, "subsystems: [ui, cli, daemon]\ntags: []\n")
	if got := read().Suggestions.Subsystems; !slices.Equal(got, []string{"ui", "cli", "daemon"}) {
		t.Errorf("hand edit not seen: %v", got)
	}

	writeV2File(t, screen, metadataRel, "tags: [spike]\n...\n")
	if got := suggestionsJSON(t, read().Suggestions); got != `{"tags":["spike"]}` {
		t.Errorf("final end marker = %s", got)
	}
	for name, tt := range map[string]struct{ raw, want string }{
		"leading start marker":      {"---\ntags: [spike]\nsubsystems: [cli]\n", "(---)"},
		"start marker between keys": {"tags: [spike]\n---\nsubsystems: [cli]\n", "(---)"},
		"key after the end marker":  {"tags: [spike]\n...\nsubsystems: [cli]\n", "subsystems is outside the mapping"},
		"unparseable":               {"tags: [spike\n", "metadata.yaml"},
		"wrong shape":               {"tags: spike\n", "tags"},
		"an alias":                  {"tags: &t [a]\nsubsystems: *t\n", "&t"},
	} {
		t.Run(name, func(t *testing.T) {
			writeV2File(t, screen, metadataRel, tt.raw)
			item := read()
			s := item.Suggestions
			if !strings.Contains(s.Error.Value, "metadata.yaml") || !strings.Contains(s.Error.Value, tt.want) ||
				s.Tags != nil || s.Subsystems != nil || s.Milestones != nil {
				t.Fatalf("suggestions = %+v", s)
			}
			if item.Document.Set || len(item.FieldDiagnostics) != 0 {
				t.Errorf("a vocabulary error reached the item: %+v", item)
			}
			// still editable: a raw save lands under the hash just read.
			res, err := client.SaveV2Content(ctx, &api.SaveV2ContentReq{Content: item.Content, ExpectedHash: item.Hash},
				api.SaveV2ContentParams{Project: "screen", Slug: fullscreen})
			if _, ok := res.(*api.V2Project); !ok || err != nil {
				t.Errorf("raw save = %#v, %v", res, err)
			}
			if project := readV2Project(t, client, "screen"); len(project.Flags) != 0 {
				t.Errorf("a vocabulary error reached the project: %+v", project.Flags)
			}
		})
	}
}

// the detail read tells a frontmatter that cannot be read as a mapping
// from one malformed field, and keeps content and hash for raw repair.
func TestV2DocumentAndFieldDiagnosticsOverHTTP(t *testing.T) {
	root := copyRehearsal(t, "screeningroom")
	client := v2FixtureClient(t, config.ProjectRef{Root: root, Name: "screen"})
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
		{"absent kind", "milestone: v0.1.x\n", nil},
		{"kind: task", "kind: task\n", []api.V2FieldDiagnostic{{Field: api.V2FieldDiagnosticFieldKind, Source: "kind: task"}}},
		{"malformed list beside a readable milestone", "tags: {a: b}\nmilestone: v0.1.x\n",
			[]api.V2FieldDiagnostic{{Field: api.V2FieldDiagnosticFieldTags, Source: "tags: {a: b}"}}},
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
			if strings.Contains(tt.front, "milestone") && item.Milestone.Value != "v0.1.x" {
				t.Errorf("milestone = %+v", item.Milestone)
			}
			if len(tt.want) > 0 && !slices.ContainsFunc(item.Summary.Flags, func(f api.V2Flag) bool { return f.Kind == api.V2FlagKindMalformed }) {
				t.Errorf("the malformed flag is gone: %+v", item.Summary.Flags)
			}
		})
	}

	line := "{title: probe, state: inbox, created: 2026-12-02, kind: task, milestone: v0.1.x}"
	writeV2File(t, root, "docs/future/probe/index.md", "---\n"+line+"\n---\n")
	item := readV2Item(t, client, "screen", "probe")
	if len(item.FieldDiagnostics) != 1 || item.FieldDiagnostics[0].Field != api.V2FieldDiagnosticFieldKind ||
		item.FieldDiagnostics[0].Source != line || item.Milestone.Value != "v0.1.x" {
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
