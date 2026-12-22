package workspace

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/michaelquigley/ranger/internal/future"
)

var errSymlink = future.ErrSymlink

// lstatPath checks the convention's real directory and each component below
// it, stopping before any symlink's target. errors name the component that
// could not be used.
func lstatPath(dir, relative string) (os.FileInfo, error) {
	path := dir
	info, err := lstat(path)
	for name := range strings.SplitSeq(filepath.ToSlash(relative), "/") {
		if err != nil {
			return nil, err
		}
		if name != "" && name != "." {
			path = filepath.Join(path, name)
			info, err = lstat(path)
		}
	}
	return info, err
}

func lstat(path string) (os.FileInfo, error) {
	info, err := os.Lstat(path)
	if err == nil && info.Mode()&os.ModeSymlink != 0 {
		return nil, &os.PathError{Op: "lstat", Path: path, Err: errSymlink}
	}
	return info, err
}

func readFile(dir, relative string) ([]byte, error) {
	if _, err := lstatPath(dir, relative); err != nil {
		return nil, err
	}
	return os.ReadFile(filepath.Join(dir, relative))
}

func readDir(dir, relative string) ([]os.DirEntry, error) {
	if _, err := lstatPath(dir, relative); err != nil {
		return nil, err
	}
	return os.ReadDir(filepath.Join(dir, relative))
}
