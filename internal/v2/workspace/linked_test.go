package workspace

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// TestLinkedProject runs v2 from a code checkout whose docs/future links to
// future/ in a sibling metadata checkout. a directory named roadmap is an
// ordinary item once the marker is present, every write lands in the
// target, and the target's worktree answers for the marks.
func TestLinkedProject(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	parent := t.TempDir()
	zrok, meta := filepath.Join(parent, "zrok"), filepath.Join(parent, "zrok-meta")
	target := filepath.Join(meta, "future")
	writeFixtureFile(t, filepath.Join(zrok, "docs", "README.md"), "docs\n")
	writeFixtureFile(t, filepath.Join(target, versionRel), "version: 2\n")
	writeFixtureFile(t, filepath.Join(target, "roadmap", "index.md"), "---\ntitle: roadmap\nstate: inbox\ncreated: 2026-12-21\n---\n")
	writeFixtureFile(t, filepath.Join(target, "kept", "index.md"), "---\ntitle: kept\nstate: pending\ncreated: 2026-12-21\n---\n")
	writeFixtureFile(t, filepath.Join(target, "doomed", "index.md"), "---\ntitle: doomed\nstate: pending\ncreated: 2026-12-21\n---\n")
	writeFixtureFile(t, filepath.Join(target, orderRel), "- kept\n- doomed\n")
	link := filepath.Join(zrok, "docs", "future")
	if err := os.Symlink("../../zrok-meta/future/", link); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{
		{"init"}, {"config", "user.email", "test@example.com"}, {"config", "user.name", "test"},
		{"add", "."}, {"commit", "-m", "seed"},
	} {
		if out, err := exec.Command("git", append([]string{"-C", meta}, args...)...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}

	loc := at(t, zrok)
	if convention, err := Detect(loc); err != nil || convention != V2 {
		t.Fatalf("convention = %v, %v", convention, err)
	}
	snap, err := Load(loc)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := snap.Items["roadmap"]; !ok {
		t.Error("an item named roadmap should load as an item")
	}
	if git := GitStatus(loc); !git.Known || git.Dirty {
		t.Fatalf("committed target = %+v", git)
	}

	kept := snap.Items["kept"]
	if err := SaveContent(loc, "kept", append(kept.Raw, "Edited.\n"...), kept.Hash); err != nil {
		t.Fatal(err)
	}
	var conflict *shared.ConflictError
	if err := SaveContent(loc, "kept", kept.Raw, kept.Hash); !errors.As(err, &conflict) {
		t.Errorf("stale save = %v, want a conflict", err)
	}
	place := Placement{Neighbor: "kept", Side: document.Before, ExpectedVersion: snap.Order.Version}
	if err := Place(loc, "doomed", snap.Items["doomed"].Hash, place); err != nil {
		t.Fatal(err)
	}
	if err := SaveSearch(loc, model.SavedSearch{Name: "mine"}, shared.VersionAbsent); err != nil {
		t.Fatal(err)
	}
	snap, err = Load(loc)
	if err != nil {
		t.Fatal(err)
	}
	doomed := snap.Items["doomed"]
	if err := Delete(loc, "doomed", doomed.Hash, snap.Order.Version); err != nil {
		t.Fatal(err)
	}
	if raw, err := os.ReadFile(filepath.Join(target, orderRel)); err != nil || string(raw) != "- kept\n" {
		t.Errorf("order after the placement and delete = %q, %v", raw, err)
	}
	if _, err := os.Stat(filepath.Join(target, "doomed")); !os.IsNotExist(err) {
		t.Errorf("deleted item still in the target: %v", err)
	}
	if info, err := os.Lstat(link); err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Errorf("the link did not survive a delete: %v", err)
	}

	git := GitStatus(loc)
	if !git.Known || !git.Items["kept"].Unstaged || !git.Items["doomed"].Unstaged || !git.Order.Unstaged {
		t.Errorf("marks = %+v", git)
	}
	if raw, err := os.ReadFile(filepath.Join(target, searchesRel)); err != nil || len(raw) == 0 {
		t.Errorf("saved search did not land in the target: %v", err)
	}
}

// inside the linked directory, v2 still refuses links: a linked marker, a
// linked item index and a linked order are each refused or omitted.
func TestLinkedProjectKeepsRefusingLinksInside(t *testing.T) {
	outside := t.TempDir()
	writeFixtureFile(t, filepath.Join(outside, "version.yaml"), "version: 2\n")
	writeFixtureFile(t, filepath.Join(outside, "index.md"), "---\ntitle: foreign\nstate: inbox\ncreated: 2026-12-21\n---\n")
	writeFixtureFile(t, filepath.Join(outside, "order.yaml"), "- foreign\n")
	target := filepath.Join(t.TempDir(), "future")
	root := t.TempDir()
	writeFixtureFile(t, filepath.Join(target, rangerRel, "notes.txt"), "")
	if err := os.MkdirAll(filepath.Join(root, "docs"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, filepath.Join(root, "docs", "future")); err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(target, versionRel)
	if err := os.Symlink(filepath.Join(outside, "version.yaml"), marker); err != nil {
		t.Fatal(err)
	}
	if _, err := Detect(at(t, root)); !errors.Is(err, future.ErrSymlink) {
		t.Fatalf("linked marker = %v", err)
	}
	if err := os.Remove(marker); err != nil {
		t.Fatal(err)
	}
	writeFixtureFile(t, marker, "version: 2\n")
	if err := os.MkdirAll(filepath.Join(target, "foreign"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "index.md"), filepath.Join(target, "foreign", "index.md")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "order.yaml"), filepath.Join(target, orderRel)); err != nil {
		t.Fatal(err)
	}
	snap, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := snap.Items["foreign"]; ok {
		t.Error("a linked index.md loaded as an item")
	}
	if !errors.Is(snap.Order.Err, future.ErrSymlink) {
		t.Errorf("linked order = %v", snap.Order.Err)
	}
}
