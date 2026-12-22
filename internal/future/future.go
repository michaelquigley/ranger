// Package future locates the directory that stands for a project's
// docs/future. it is the one place a link is followed: a symlink at
// docs/future names the roadmap's directory, which may live in another
// checkout. the project keeps its own root for discovery and naming.
package future

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Rel is the convention's directory, relative to the project root.
const Rel = "docs/future"

// ErrSymlink refuses a link where the convention wants a real directory.
var ErrSymlink = errors.New("symlink refused")

// Location is a project's checkout root and the real directory that
// stands for docs/future there: the link's destination when docs/future is
// a link, and docs/future itself otherwise.
type Location struct {
	Root string
	Dir  string
}

// Resolve locates docs/future under root, fresh on every call. a linked
// docs refuses. an ordinary or absent docs/future is used where it is. a
// link at docs/future is followed to its destination, which must be a
// directory outside git metadata. a link that cannot be used is a project
// error that names the link and leaves it in place.
func Resolve(root string) (Location, error) {
	docs := filepath.Join(root, "docs")
	link := filepath.Join(root, filepath.FromSlash(Rel))
	ordinary := Location{Root: root, Dir: link}
	if info, err := os.Lstat(docs); err == nil && info.Mode()&os.ModeSymlink != 0 {
		return Location{}, &os.PathError{Op: "lstat", Path: docs, Err: ErrSymlink}
	}
	if info, err := os.Lstat(link); err != nil || info.Mode()&os.ModeSymlink == 0 {
		return ordinary, nil
	}
	return follow(root, link)
}

func follow(root, link string) (Location, error) {
	dir, err := filepath.EvalSymlinks(link)
	if err != nil {
		return Location{}, fmt.Errorf("%s: link cannot be followed: %v", link, err)
	}
	info, err := os.Stat(dir)
	if err != nil {
		return Location{}, fmt.Errorf("%s: link destination %s: %v", link, dir, err)
	}
	if !info.IsDir() {
		return Location{}, fmt.Errorf("%s: link destination %s is not a directory", link, dir)
	}
	for name := range strings.SplitSeq(filepath.ToSlash(dir), "/") {
		if name == ".git" {
			return Location{}, fmt.Errorf("%s: link destination %s is in git metadata", link, dir)
		}
	}
	return Location{Root: root, Dir: dir}, nil
}

// GitScope names the worktree to ask for status and the slash-separated
// path of sub, a directory under the convention's directory, relative to
// that worktree. the worktree is the nearest ancestor of that directory,
// itself included, holding a .git entry, found by name alone, for an
// ordinary docs/future and a linked one alike. ok is false when no
// worktree holds the directory.
func (l Location) GitScope(sub string) (worktree, scope string, ok bool) {
	dir := filepath.Join(l.Dir, filepath.FromSlash(sub))
	for worktree = dir; ; {
		if _, err := os.Lstat(filepath.Join(worktree, ".git")); err == nil {
			break
		}
		parent := filepath.Dir(worktree)
		if parent == worktree {
			return "", "", false
		}
		worktree = parent
	}
	scope, err := filepath.Rel(worktree, dir)
	if err != nil {
		return "", "", false
	}
	return worktree, filepath.ToSlash(scope), true
}
