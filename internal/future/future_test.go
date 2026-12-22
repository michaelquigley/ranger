package future

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func mkdir(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(path, 0o755); err != nil {
		t.Fatal(err)
	}
}

func link(t *testing.T, target, path string) {
	t.Helper()
	mkdir(t, filepath.Dir(path))
	if err := os.Symlink(target, path); err != nil {
		t.Fatal(err)
	}
}

// siblings lays out the motivating case: zrok's docs/future links to
// future/ directly under zrok-meta, a sibling checkout.
func siblings(t *testing.T) (zrok, meta string) {
	t.Helper()
	parent := t.TempDir()
	zrok, meta = filepath.Join(parent, "zrok"), filepath.Join(parent, "zrok-meta")
	mkdir(t, filepath.Join(meta, "future"))
	link(t, "../../zrok-meta/future/", filepath.Join(zrok, "docs", "future"))
	return zrok, meta
}

func TestResolveOrdinary(t *testing.T) {
	root := t.TempDir()
	want := Location{Root: root, Dir: filepath.Join(root, "docs", "future")}
	if loc, err := Resolve(root); err != nil || loc != want {
		t.Errorf("absent docs: %+v, %v", loc, err)
	}
	mkdir(t, want.Dir)
	if loc, err := Resolve(root); err != nil || loc != want {
		t.Errorf("ordinary docs/future: %+v, %v", loc, err)
	}
}

func TestResolveFollowsTheLink(t *testing.T) {
	zrok, meta := siblings(t)
	want := Location{Root: zrok, Dir: filepath.Join(meta, "future")}
	if loc, err := Resolve(zrok); err != nil || loc != want {
		t.Errorf("relative link: %+v, %v, want %+v", loc, err, want)
	}

	// an absolute link to a different depth in the other checkout.
	root := t.TempDir()
	deep := filepath.Join(t.TempDir(), "meta", "plans", "future")
	mkdir(t, deep)
	link(t, deep, filepath.Join(root, "docs", "future"))
	if loc, err := Resolve(root); err != nil || loc.Dir != deep {
		t.Errorf("absolute link: %+v, %v", loc, err)
	}
}

func TestResolveRefusals(t *testing.T) {
	outside := t.TempDir()
	mkdir(t, filepath.Join(outside, "docs", "future"))
	mkdir(t, filepath.Join(outside, "repo", ".git", "future"))
	if err := os.WriteFile(filepath.Join(outside, "file"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	for name, tt := range map[string]struct {
		rel, target, text string
	}{
		"linked docs":   {"docs", filepath.Join(outside, "docs"), "docs: symlink refused"},
		"dangling":      {"docs/future", filepath.Join(outside, "missing"), "docs/future: link cannot be followed"},
		"cycle":         {"docs/future", "future", "docs/future: link cannot be followed"},
		"file":          {"docs/future", filepath.Join(outside, "file"), "is not a directory"},
		"git metadata":  {"docs/future", filepath.Join(outside, "repo", ".git", "future"), "is in git metadata"},
		"the .git name": {"docs/future", filepath.Join(outside, "repo", ".git"), "is in git metadata"},
	} {
		t.Run(name, func(t *testing.T) {
			root := t.TempDir()
			path := filepath.Join(root, filepath.FromSlash(tt.rel))
			link(t, tt.target, path)
			_, err := Resolve(root)
			if err == nil || !strings.Contains(err.Error(), tt.text) || !strings.Contains(err.Error(), path+":") {
				t.Fatalf("err = %v, want %q naming %s", err, tt.text, path)
			}
			// a location failure is not an absent marker.
			if errors.Is(err, os.ErrNotExist) {
				t.Errorf("err = %v reads as not-exist", err)
			}
			if info, err := os.Lstat(path); err != nil || info.Mode()&os.ModeSymlink == 0 {
				t.Errorf("the link was not left in place: %v", err)
			}
		})
	}
}

func TestGitScope(t *testing.T) {
	// an ordinary project in a subdirectory of its worktree.
	top := t.TempDir()
	mkdir(t, filepath.Join(top, ".git"))
	root := filepath.Join(top, "services", "api")
	if worktree, scope, ok := (Location{Root: root, Dir: filepath.Join(root, "docs", "future")}).GitScope("roadmap"); !ok ||
		worktree != top || scope != "services/api/docs/future/roadmap" {
		t.Errorf("subdirectory project: %q %q %v", worktree, scope, ok)
	}

	zrok, meta := siblings(t)
	loc, err := Resolve(zrok)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, ok := loc.GitScope(""); ok {
		t.Error("a destination with no worktree above it has no scope")
	}
	mkdir(t, filepath.Join(meta, ".git"))
	for sub, want := range map[string]string{"": "future", "roadmap": "future/roadmap"} {
		if worktree, scope, ok := loc.GitScope(sub); !ok || worktree != meta || scope != want {
			t.Errorf("linked %q: %q %q %v", sub, worktree, scope, ok)
		}
	}
	// a .git file marks a worktree too, and the scope directory can be its
	// root: here a v1 roadmap that is its own checkout.
	roadmap := filepath.Join(meta, "future", "roadmap")
	mkdir(t, roadmap)
	if err := os.WriteFile(filepath.Join(roadmap, ".git"), []byte("gitdir: elsewhere\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if worktree, scope, ok := loc.GitScope("roadmap"); !ok || worktree != roadmap || scope != "." {
		t.Errorf("worktree root: %q %q %v", worktree, scope, ok)
	}
}
