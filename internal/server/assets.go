package server

import (
	"errors"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/michaelquigley/ranger/internal/future"
)

// ProjectAssets serves the named project's roadmap files through Assets.
func ProjectAssets(projects *Projects) http.Handler {
	return projectAssets(projects, "roadmap")
}

// FutureAssets serves the named project's future files through Assets.
func FutureAssets(projects *Projects) http.Handler {
	return projectAssets(projects, "")
}

// projectAssets resolves docs/future for each request and serves scope
// below it. serving a file needs no project load and no marker; a
// location that cannot be resolved is a 404, like any missing file.
func projectAssets(projects *Projects, scope string) http.Handler {
	return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		name, rest, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
		if name == "" {
			http.NotFound(rw, r)
			return
		}
		root, err := projects.rootFor(name)
		if err != nil {
			var unknown *UnknownProjectError
			if errors.As(err, &unknown) {
				http.NotFound(rw, r)
				return
			}
			http.Error(rw, err.Error(), http.StatusInternalServerError)
			return
		}
		loc, err := future.Resolve(root)
		if err != nil {
			http.NotFound(rw, r)
			return
		}
		scoped := r.Clone(r.Context())
		scoped.URL.Path = "/" + rest
		Assets(filepath.Join(loc.Dir, scope)).ServeHTTP(rw, scoped)
	})
}

// Assets serves the roadmap directory's files read-only — the relative
// images and attachments item bodies reference. fresh disk read per
// request, files only: a directory request 404s rather than listing. no
// dot-prefixed component is ever served and no symlink component is
// followed — assets are real files physically under the served directory.
// that directory is verified non-symlink per request, and the project
// routes pass one future.Resolve has already kept out of git metadata, so
// nothing this handler opens can be git metadata.
func Assets(dir string) http.Handler {
	return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(rw, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name == "" {
			http.NotFound(rw, r)
			return
		}
		parts := strings.Split(name, "/")
		for _, part := range parts {
			if strings.HasPrefix(part, ".") {
				http.NotFound(rw, r)
				return
			}
		}
		if info, err := os.Lstat(dir); err != nil || info.Mode()&os.ModeSymlink != 0 {
			http.NotFound(rw, r)
			return
		}
		root, err := os.OpenRoot(dir)
		if err != nil {
			http.NotFound(rw, r)
			return
		}
		defer root.Close()
		var info os.FileInfo
		for i := range parts {
			info, err = root.Lstat(path.Join(parts[:i+1]...))
			if err != nil || info.Mode()&os.ModeSymlink != 0 {
				http.NotFound(rw, r)
				return
			}
		}
		if !info.Mode().IsRegular() {
			http.NotFound(rw, r)
			return
		}
		f, err := root.Open(name)
		if err != nil {
			http.NotFound(rw, r)
			return
		}
		defer f.Close()
		http.ServeContent(rw, r, name, info.ModTime(), f)
	})
}
