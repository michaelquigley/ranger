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
	"github.com/michaelquigley/ranger/internal/document"
)

func TestV2SavedFiltersOverHTTP(t *testing.T) {
	root := t.TempDir()
	writeFuture(t, root, ".ranger/version.yaml", "version: 2\n")
	client := v2FixtureClient(t, config.ProjectRef{Name: "trial", Root: root})
	ctx := context.Background()
	path := filepath.Join(root, "docs", "future", ".ranger", "filters.yaml")

	saved := readV2Project(t, client, "trial").SavedFilters
	if saved.Version.Value != document.VersionAbsent || len(saved.Entries) != 0 || saved.Error.Set {
		t.Fatalf("before the first save = %+v", saved)
	}
	version := saved.Version.Value
	// each operation reads the version the last answer carried and leaves the
	// file holding exactly want.
	wrote := func(res any, err error, want string) api.V2SavedFilters {
		t.Helper()
		project, ok := res.(*api.V2Project)
		if err != nil || !ok {
			t.Fatalf("answer = %#v, %v", res, err)
		}
		if raw, err := os.ReadFile(path); err != nil || string(raw) != want {
			t.Fatalf("filters.yaml = %q, %v, want %q", raw, err, want)
		}
		version = project.SavedFilters.Version.Value
		if version != document.Hash([]byte(want)) {
			t.Fatalf("version = %q", version)
		}
		return project.SavedFilters
	}
	save := func(name, expression string) (api.SaveV2FilterRes, error) {
		return client.SaveV2Filter(ctx, &api.SaveV2FilterReq{Name: name, Expression: expression, ExpectedVersion: version}, api.SaveV2FilterParams{Project: "trial"})
	}
	rename := func(name, to string) (api.RenameV2FilterRes, error) {
		return client.RenameV2Filter(ctx, &api.RenameV2FilterReq{Name: name, To: to, ExpectedVersion: version}, api.RenameV2FilterParams{Project: "trial"})
	}
	remove := func(name string) (api.RemoveV2FilterRes, error) {
		return client.RemoveV2Filter(ctx, &api.RemoveV2FilterReq{Name: name, ExpectedVersion: version}, api.RemoveV2FilterParams{Project: "trial"})
	}
	open := func(view api.V2View, name api.OptString) (api.SetV2DefaultFilterRes, error) {
		return client.SetV2DefaultFilter(ctx, &api.SetV2DefaultFilterReq{View: view, Name: name, ExpectedVersion: version}, api.SetV2DefaultFilterParams{Project: "trial"})
	}

	res, err := save(" Direction ", " kind:epic OR tag:strategic ")
	wrote(res, err, "filters:\n  Direction: 'kind:epic OR tag:strategic'\n")
	opened, err := open(api.V2ViewRoadmap, api.NewOptString("Direction"))
	wrote(opened, err, "filters:\n  Direction: 'kind:epic OR tag:strategic'\ndefaults:\n  roadmap: Direction\n")
	opened, err = open(api.V2ViewQueue, api.NewOptString("Direction"))
	wrote(opened, err, "filters:\n  Direction: 'kind:epic OR tag:strategic'\ndefaults:\n  roadmap: Direction\n  queue: Direction\n")
	renamed, err := rename("Direction", "Long view")
	got := wrote(renamed, err, "filters:\n  Long view: 'kind:epic OR tag:strategic'\ndefaults:\n  roadmap: Long view\n  queue: Long view\n")
	if got.Defaults.Roadmap.Value != "Long view" || got.Defaults.Queue.Value != "Long view" || got.Entries[0].Name != "Long view" {
		t.Fatalf("after the rename = %+v", got)
	}
	opened, err = open(api.V2ViewQueue, api.OptString{})
	const settled = "filters:\n  Long view: 'kind:epic OR tag:strategic'\ndefaults:\n  roadmap: Long view\n"
	if got := wrote(opened, err, settled); got.Defaults.Queue.Set || !got.Defaults.Roadmap.Set {
		t.Fatalf("one default cleared = %+v", got.Defaults)
	}

	for _, test := range []struct{ name, expression, want string }{
		{"Everything", "kind:epic", "choose another name"},
		{" ", "kind:epic", "needs a name"},
		{"Bad", "kin:epic", "column 1: kin is not a field"},
		{"Empty", " ", "the filter is empty"},
		{"Lines", "kind:epic\ntag:strategic", "one line"},
	} {
		res, err := save(test.name, test.expression)
		if bad, ok := res.(*api.SaveV2FilterBadRequest); err != nil || !ok || !strings.Contains(bad.Message, test.want) {
			t.Errorf("save %q as %q = %#v, %v", test.expression, test.name, res, err)
		}
	}

	// a hand edit after the read refuses every operation and stays whole.
	const byHand = "# mine\n" + settled + "  queue: Gone\n"
	stale := version
	writeFuture(t, root, ".ranger/filters.yaml", byHand)
	for name, call := range map[string]func() (any, error){
		"save":    func() (any, error) { return save("Long view", "kind:story") },
		"rename":  func() (any, error) { return rename("Long view", "Other") },
		"remove":  func() (any, error) { return remove("Long view") },
		"default": func() (any, error) { return open(api.V2ViewQueue, api.NewOptString("Long view")) },
	} {
		res, err := call()
		if conflict, ok := res.(*api.Conflict); err != nil || !ok || conflict.Reason != api.ConflictReasonFiltersConflict {
			t.Errorf("stale %s = %#v, %v", name, res, err)
		}
	}
	saved = readV2Project(t, client, "trial").SavedFilters
	if saved.Defaults.Queue.Value != "Gone" || saved.Version.Value == stale {
		t.Fatalf("after the hand edit = %+v", saved)
	}
	version = saved.Version.Value
	removed, err := remove("Long view")
	wrote(removed, err, "# mine\nfilters:\ndefaults:\n  queue: Gone\n")

	// an expression that cannot be read stays readable as text, and only a
	// broken structure costs the file its version.
	writeFuture(t, root, ".ranger/filters.yaml", "filters:\n  Bad: 'kind:epic kin:x'\n  Empty: ''\n")
	saved = readV2Project(t, client, "trial").SavedFilters
	if len(saved.Entries) != 2 || saved.Entries[0].Expression != "kind:epic kin:x" || saved.Entries[0].Error.Value.Column != 11 || !saved.Entries[1].Error.Set {
		t.Fatalf("unreadable expressions = %+v", saved)
	}
	const broken = "filters:\n  Two lines:\n    'kind:epic'\n"
	writeFuture(t, root, ".ranger/filters.yaml", broken)
	filtered, err := client.GetV2Project(ctx, api.GetV2ProjectParams{Project: "trial", Filter: api.NewOptString("kind:epic")})
	project, ok := filtered.(*api.V2Project)
	if err != nil || !ok || !project.Filter.Set || !strings.Contains(project.SavedFilters.Error.Value, "filters.yaml: line 2") || project.SavedFilters.Version.Set {
		t.Fatalf("unreadable file = %#v, %v", filtered, err)
	}
	res, err = save("Direction", "kind:epic")
	if _, ok := res.(*api.SaveV2FilterBadRequest); err != nil || !ok {
		t.Fatalf("save over an unreadable file = %#v, %v", res, err)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != broken {
		t.Fatalf("filters.yaml = %q, %v", raw, err)
	}

	// a stray carriage return costs the saved filters and nothing else.
	writeFuture(t, root, "epic/index.md", "---\ntitle: Epic\nstate: pending\nkind: epic\n---\n")
	const stray = "filters:\n  Direction: 'kind:epic'\r  Other: 'x'\n"
	writeFuture(t, root, ".ranger/filters.yaml", stray)
	filtered, err = client.GetV2Project(ctx, api.GetV2ProjectParams{Project: "trial", Filter: api.NewOptString("kind:epic")})
	project, ok = filtered.(*api.V2Project)
	if err != nil || !ok || len(project.Items) != 1 || !slices.Equal(project.Filter.Value.Matches, []string{"epic"}) ||
		!strings.Contains(project.SavedFilters.Error.Value, "use LF or CRLF line endings") || project.SavedFilters.Version.Set {
		t.Fatalf("stray carriage return = %#v, %v", filtered, err)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != stray {
		t.Fatalf("filters.yaml = %q, %v", raw, err)
	}
}
