package server

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/config"
	"github.com/michaelquigley/ranger/internal/document"
)

func TestV2SavedSearchGuardOverHTTP(t *testing.T) {
	root := t.TempDir()
	writeFuture(t, root, ".ranger/version.yaml", "version: 2\n")
	client := v2FixtureClient(t, config.ProjectRef{Name: "trial", Root: root})
	params := api.SaveV2SearchParams{Project: "trial"}
	ctx := context.Background()
	path := filepath.Join(root, "docs", "future", ".ranger", "searches.yaml")
	initial := readV2Project(t, client, "trial").SavedSearches
	if initial.Version.Value != document.VersionAbsent || len(initial.Entries) != 0 || initial.Error.Set {
		t.Fatalf("initial shortcuts = %+v", initial)
	}
	criteria := api.V2SearchCriteria{Q: "hover", Kind: "defect", Tag: "review", Subsystem: "ui", Milestone: "v1"}
	req := &api.SaveV2SearchReq{Name: "Hover bugs", Criteria: criteria, ExpectedVersion: initial.Version.Value}
	res, err := client.SaveV2Search(ctx, req, params)
	project, ok := res.(*api.V2Project)
	if err != nil || !ok {
		t.Fatalf("save search = %#v, %v", res, err)
	}
	saved := project.SavedSearches
	if len(saved.Entries) != 1 || saved.Entries[0] != (api.V2SavedSearch{Name: req.Name, Criteria: criteria}) {
		t.Fatalf("saved shortcuts = %+v", saved)
	}
	assertSearchFile := func(want string) {
		t.Helper()
		raw, err := os.ReadFile(path)
		if err != nil || string(raw) != want {
			t.Fatalf("searches.yaml = %q, %v, want %q", raw, err, want)
		}
	}
	const first = `"Hover bugs": {q: "hover", kind: "defect", tag: "review", subsystem: "ui", milestone: "v1"}` + "\n"
	assertSearchFile(first)
	if saved.Version.Value != document.Hash([]byte(first)) {
		t.Fatalf("saved shortcut version = %+v", saved.Version)
	}

	const changedByHand = first + "Other: {q: other} # hand-entered\n"
	writeFuture(t, root, ".ranger/searches.yaml", changedByHand)
	req.ExpectedVersion = saved.Version.Value
	req.Criteria = api.V2SearchCriteria{Q: "drag"}
	res, err = client.SaveV2Search(ctx, req, params)
	if conflict, ok := res.(*api.Conflict); !ok || err != nil || conflict.Reason != api.ConflictReasonSearchesConflict {
		t.Fatalf("stale save = %#v, %v", res, err)
	}
	assertSearchFile(changedByHand)

	req.ExpectedVersion = readV2Project(t, client, "trial").SavedSearches.Version.Value
	res, err = client.SaveV2Search(ctx, req, params)
	project, ok = res.(*api.V2Project)
	if err != nil || !ok || len(project.SavedSearches.Entries) != 2 || project.SavedSearches.Entries[0].Criteria != req.Criteria {
		t.Fatalf("replacement entries = %#v, %v", res, err)
	}
	const replaced = `"Hover bugs": {q: "drag"}` + "\nOther: {q: other} # hand-entered\n"
	assertSearchFile(replaced)

	req.ExpectedVersion = project.SavedSearches.Version.Value
	req.Name = strings.Repeat("x", 1023)
	res, err = client.SaveV2Search(ctx, req, params)
	if bad, ok := res.(*api.SaveV2SearchBadRequest); !ok || err != nil || !strings.Contains(bad.Message, "key limit") {
		t.Fatalf("save with long name = %#v, %v", res, err)
	}
	assertSearchFile(replaced)
	req.Name = "Hover bugs"

	for _, malformed := range []string{"Bad: &alias {}\n", "First: {q: \"one\n  # two\"}\n"} {
		writeFuture(t, root, ".ranger/searches.yaml", malformed)
		broken := readV2Project(t, client, "trial").SavedSearches
		if !strings.Contains(broken.Error.Value, "searches.yaml") || broken.Version.Set || len(broken.Entries) != 0 {
			t.Fatalf("broken shortcuts = %+v", broken)
		}
		res, err = client.SaveV2Search(ctx, req, params)
		if _, ok := res.(*api.SaveV2SearchBadRequest); !ok || err != nil {
			t.Fatalf("save over unreadable file = %#v, %v", res, err)
		}
		assertSearchFile(malformed)
	}
}

func TestV2RemoveSavedSearchGuardOverHTTP(t *testing.T) {
	root := t.TempDir()
	writeFuture(t, root, ".ranger/version.yaml", "version: 2\n")
	const first = "First: {q: first} # kept by hand\n"
	const last = "'Last: queue': {kind: defect} # keep until last\n"
	const original = first + "Middle: {q: middle}\n" + last
	writeFuture(t, root, ".ranger/searches.yaml", original)
	client := v2FixtureClient(t, config.ProjectRef{Name: "trial", Root: root})
	params := api.RemoveV2SearchParams{Project: "trial"}
	ctx := context.Background()
	path := filepath.Join(root, "docs", "future", ".ranger", "searches.yaml")
	version := readV2Project(t, client, "trial").SavedSearches.Version.Value
	remove := func(name string, wantBytes string, wantCount int) {
		t.Helper()
		res, err := client.RemoveV2Search(ctx, &api.RemoveV2SearchReq{Name: name, ExpectedVersion: version}, params)
		project, ok := res.(*api.V2Project)
		if err != nil || !ok {
			t.Fatalf("remove %q = %#v, %v", name, res, err)
		}
		saved := project.SavedSearches
		if len(saved.Entries) != wantCount || saved.Error.Set || saved.Version.Value != document.Hash([]byte(wantBytes)) {
			t.Fatalf("shortcuts after removing %q = %+v", name, saved)
		}
		if raw, err := os.ReadFile(path); err != nil || string(raw) != wantBytes {
			t.Fatalf("searches.yaml = %q, %v, want %q", raw, err, wantBytes)
		}
		version = saved.Version.Value
	}
	remove("Middle", first+last, 2)
	res, err := client.RemoveV2Search(ctx, &api.RemoveV2SearchReq{Name: "First", ExpectedVersion: document.Hash([]byte(original))}, params)
	if conflict, ok := res.(*api.Conflict); !ok || err != nil || conflict.Reason != api.ConflictReasonSearchesConflict {
		t.Fatalf("stale removal = %#v, %v", res, err)
	}
	if raw, err := os.ReadFile(path); err != nil || string(raw) != first+last {
		t.Fatalf("stale removal changed searches.yaml to %q, %v", raw, err)
	}
	remove("First", last, 1)
	remove("Last: queue", "", 0)
	remove("Last: queue", "", 0)
}
