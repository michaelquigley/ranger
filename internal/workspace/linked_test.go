package workspace

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/michaelquigley/ranger/internal/model"
)

// linkedCheckouts lays out zrok with docs/future linked to future/ under a
// sibling zrok-meta, each its own repository, and returns both roots.
func linkedCheckouts(t *testing.T, files map[string]string) (zrok, meta string) {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	parent := t.TempDir()
	zrok, meta = filepath.Join(parent, "zrok"), filepath.Join(parent, "zrok-meta")
	writeFiles(t, zrok, map[string]string{"main.go": "package main\n", "docs/README.md": "docs\n"})
	writeFiles(t, meta, map[string]string{"README.md": "meta\n"})
	writeFiles(t, filepath.Join(meta, "future"), files)
	if err := os.Symlink("../../zrok-meta/future/", filepath.Join(zrok, "docs", "future")); err != nil {
		t.Fatal(err)
	}
	for _, root := range []string{zrok, meta} {
		for _, args := range [][]string{
			{"init"}, {"config", "user.email", "test@example.com"}, {"config", "user.name", "test"},
			{"add", "."}, {"commit", "-m", "seed"},
		} {
			if out, err := exec.Command("git", append([]string{"-C", root}, args...)...).CombinedOutput(); err != nil {
				t.Fatalf("git %v: %v\n%s", args, err, out)
			}
		}
	}
	return zrok, meta
}

func TestLinkedRoadmap(t *testing.T) {
	zrok, meta := linkedCheckouts(t, map[string]string{
		"roadmap/first.md":   "---\ntitle: first\nstate: inbox\n---\n",
		"roadmap/order.yaml": "inbox:\n  - first.md\n",
	})
	if got := DiscoverRoot(filepath.Join(zrok, "docs")); got != zrok {
		t.Fatalf("root = %s, want %s", got, zrok)
	}
	w := New(at(t, zrok))
	roadmap := filepath.Join(meta, "future", "roadmap")

	// the legacy order move happens in zrok-meta.
	snap, err := w.Load()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(roadmap, ".ranger", "order.yaml")); err != nil {
		t.Errorf("order.yaml did not move into .ranger in the target: %v", err)
	}
	if status := w.GitStatus(); !status.Known || !status.Dirty {
		t.Errorf("the order move should dirty the board: %+v", status)
	}

	item, _ := snap.Item("first.md")
	if err := w.Transition("first.md", model.Researching, item.Hash, snap.OrderVersion, nil); err != nil {
		t.Fatal(err)
	}
	temp, err := w.CreateDraft("second", "")
	if err != nil {
		t.Fatal(err)
	}
	if fin, err := w.FinalizeDraft(temp); err != nil || fin.Outcome != Finalized {
		t.Fatalf("capture = %+v, %v", fin, err)
	}
	status := w.GitStatus()
	if !status.Known || !status.Files["first.md"] || !status.Files["second.md"] || !status.Files[".ranger/order.yaml"] {
		t.Errorf("marks = %+v", status)
	}

	// a code-only change leaves the board's marks alone.
	if err := os.WriteFile(filepath.Join(zrok, "main.go"), []byte("package main // edited\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if out, err := exec.Command("git", "-C", meta, "add", ".").CombinedOutput(); err != nil {
		t.Fatalf("git add: %v\n%s", err, out)
	}
	if out, err := exec.Command("git", "-C", meta, "commit", "-m", "board").CombinedOutput(); err != nil {
		t.Fatalf("git commit: %v\n%s", err, out)
	}
	if status := w.GitStatus(); !status.Known || status.Dirty {
		t.Errorf("a code-only change dirtied the board: %+v", status)
	}
}
