package gitstatus

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestReadScopes(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	repo := t.TempDir()
	if out, err := exec.Command("git", "-C", repo, "init").CombinedOutput(); err != nil {
		t.Fatalf("git init: %v\n%s", err, out)
	}
	for _, rel := range []string{":future/item/index.md", "future/other.md", "outside.md"} {
		path := filepath.Join(repo, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	// a leading colon would be pathspec magic without --literal-pathspecs.
	if got := Read(repo, ":future"); !got.Known || len(got.Paths) != 1 || !got.Paths["item/index.md"].Untracked {
		t.Errorf(":future = %+v", got)
	}
	if got := Read(repo, "."); !got.Known || len(got.Paths) != 3 || !got.Paths["future/other.md"].Untracked {
		t.Errorf(". = %+v", got)
	}
}
