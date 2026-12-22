package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/michaelquigley/push/build"
	"github.com/michaelquigley/ranger/internal/config"
	"github.com/michaelquigley/ranger/internal/server"
)

// TestServeBootstrapFailFast keeps serve's error tier visibly distinct
// from the daemon's per-project degradation: one root is the whole point
// of the process, so a bad repository refuses at startup.
func TestServeBootstrapFailFast(t *testing.T) {
	root := t.TempDir() // no roadmap directory
	if _, _, err := serveBootstrap(root, 4114); err == nil || !strings.Contains(err.Error(), "roadmap directory") {
		t.Fatalf("err = %v", err)
	}
}

func TestServeBootstrapServesTheSharedMux(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "docs", "future", "roadmap"), 0o755); err != nil {
		t.Fatal(err)
	}
	cfg, mux, err := serveBootstrap(root, 0)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 4114 {
		t.Errorf("port must default: %d", cfg.Port)
	}
	srv := httptest.NewServer(mux)
	defer srv.Close()
	resp, err := http.Get(srv.URL + "/api/v1/projects")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("project index over the assembled mux: %d", resp.StatusCode)
	}
}

func TestServeBootstrapV2(t *testing.T) {
	root := t.TempDir()
	future := filepath.Join(root, "docs", "future")
	ranger := filepath.Join(future, ".ranger")
	if err := os.MkdirAll(ranger, 0o755); err != nil {
		t.Fatal(err)
	}
	if _, _, err := serveBootstrap(root, 0); err == nil || !strings.Contains(err.Error(), "version.yaml") {
		t.Fatalf("missing marker error = %v", err)
	}
	if err := os.WriteFile(filepath.Join(ranger, "version.yaml"), []byte("version: 2\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	for path, content := range map[string]string{
		filepath.Join(future, "attachment.txt"): "attachment",
		filepath.Join(ranger, "order.yaml"):     "invalid order YAML",
	} {
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	cfg, mux, err := serveBootstrap(root, 0)
	if err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]int{
		"/api/v1/projects/" + cfg.Default + "/v2/project":         http.StatusOK,
		"/future/" + cfg.Default + "/attachment.txt":              http.StatusOK,
		"/future/" + cfg.Default + "/.ranger/version.yaml":        http.StatusNotFound,
		"/future/another/attachment.txt":                          http.StatusNotFound,
		"/future/" + cfg.Default + "/..%2fanother/attachment.txt": http.StatusNotFound,
	} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != want {
			t.Errorf("GET %s = %d, want %d", path, rec.Code, want)
		}
	}
}

func TestFutureAssetsStayInTheirProject(t *testing.T) {
	cfg := &config.Config{Default: "a"}
	for _, name := range []string{"a", "b"} {
		root := t.TempDir()
		future := filepath.Join(root, "docs", "future")
		if err := os.MkdirAll(future, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(future, "attachment.txt"), []byte(name), 0o644); err != nil {
			t.Fatal(err)
		}
		cfg.Projects = append(cfg.Projects, config.ProjectRef{Name: name, Root: root})
	}
	mux, err := buildMux(server.NewProjects(func() (*config.Config, error) { return cfg, nil }))
	if err != nil {
		t.Fatal(err)
	}
	get := func(path string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return rec
	}
	for _, name := range []string{"a", "b"} {
		if rec := get("/future/" + name + "/attachment.txt"); rec.Code != http.StatusOK || rec.Body.String() != name {
			t.Errorf("GET project %s = %d %q", name, rec.Code, rec.Body.String())
		}
	}
	if rec := get("/future/a/..%2fb/attachment.txt"); rec.Code != http.StatusNotFound {
		t.Errorf("cross-project path = %d %q", rec.Code, rec.Body.String())
	}
}

// TestDiscoverFrom covers --project: relative and absolute directories,
// upward discovery from a subdirectory, and refusal of anything that is
// not an existing directory before discovery starts.
func TestDiscoverFrom(t *testing.T) {
	root := t.TempDir()
	deep := filepath.Join(root, "a", "b")
	if err := os.MkdirAll(filepath.Join(root, "docs", "future", "roadmap"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(deep, 0o755); err != nil {
		t.Fatal(err)
	}
	if got, err := discoverFrom(deep); err != nil || got != root {
		t.Errorf("absolute: %q, %v", got, err)
	}
	t.Chdir(filepath.Join(root, "a"))
	for _, dir := range []string{"b", ".", "../a/b"} {
		if got, err := discoverFrom(dir); err != nil || got != root {
			t.Errorf("relative %q: %q, %v", dir, got, err)
		}
	}
	file := filepath.Join(root, "file")
	if err := os.WriteFile(file, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	for _, dir := range []string{filepath.Join(root, "missing"), "missing", "missing/..", file} {
		if _, err := discoverFrom(dir); err == nil || !strings.Contains(err.Error(), "--project "+dir) {
			t.Errorf("%q: err = %v", dir, err)
		}
	}
}

// TestServeFlagsExclusive: only an explicitly supplied --project conflicts
// with --config, and an explicitly empty value of either refuses rather
// than falling back to the working directory. each case fails before
// binding anything.
func TestServeFlagsExclusive(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "config.yaml")
	run := func(args ...string) error {
		cmd := newServeCmd()
		cmd.SetArgs(args)
		cmd.SilenceUsage, cmd.SilenceErrors = true, true
		return cmd.Execute()
	}
	for _, args := range [][]string{{"--project", ".", "--config", missing}, {"--config", missing, "--project", t.TempDir()}} {
		if err := run(args...); err == nil || !strings.Contains(err.Error(), "none of the others") {
			t.Errorf("%v: err = %v", args, err)
		}
	}
	for _, name := range []string{"--project", "--config"} {
		for _, args := range [][]string{{name, ""}, {name + "="}} {
			if err := run(args...); err == nil || err.Error() != name+" is empty" {
				t.Errorf("%q: an explicitly empty value must refuse: err = %v", args, err)
			}
		}
	}
	if err := run("--config", missing); err == nil || !strings.Contains(err.Error(), "the server starts only on a valid config: create "+missing) {
		t.Errorf("the default --project must not conflict: err = %v", err)
	}
}

// TestServePlanConfig: serve --config uses the daemon's config with its
// per-request reload and per-project availability, and an explicit --port
// overrides the config's port, decided once at bootstrap.
func TestServePlanConfig(t *testing.T) {
	healthy := t.TempDir()
	if err := os.MkdirAll(filepath.Join(healthy, "docs", "future", "roadmap"), 0o755); err != nil {
		t.Fatal(err)
	}
	broken := t.TempDir() // no roadmap directory
	path := writeConfig(t, "projects:\n  - root: "+healthy+"\n    name: healthy\n  - root: "+broken+"\n    name: broken\nport: 4200\n")

	if port, _, _, err := servePlan(".", path, config.DefaultPort, true); err != nil || port != config.DefaultPort {
		t.Errorf("explicit --port: %d, %v", port, err)
	}
	port, mux, _, err := servePlan(".", path, config.DefaultPort, false)
	if err != nil || port != 4200 {
		t.Fatalf("config port: %d, %v", port, err)
	}
	index := func() map[string]bool {
		t.Helper()
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/projects", nil))
		var idx struct {
			Projects []struct {
				Name      string `json:"name"`
				Available bool   `json:"available"`
			} `json:"projects"`
		}
		if err := json.NewDecoder(rec.Body).Decode(&idx); err != nil {
			t.Fatal(err)
		}
		got := map[string]bool{}
		for _, p := range idx.Projects {
			got[p.Name] = p.Available
		}
		return got
	}
	if got := index(); len(got) != 2 || !got["healthy"] || got["broken"] {
		t.Errorf("availability = %v", got)
	}
	if err := os.WriteFile(path, []byte("projects:\n  - root: "+healthy+"\n    name: renamed\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := index(); len(got) != 1 || !got["renamed"] {
		t.Errorf("a config edit must land on the next request: %v", got)
	}
}

// TestServePlanProject: the single-project mode keeps its fail-fast tier
// and its port.
func TestServePlanProject(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "docs", "future", "roadmap"), 0o755); err != nil {
		t.Fatal(err)
	}
	if port, _, banner, err := servePlan(root, "", 4300, true); err != nil || port != 4300 || banner != "serving "+root {
		t.Errorf("project: %d %q %v", port, banner, err)
	}
	if _, _, _, err := servePlan(t.TempDir(), "", 4300, false); err == nil || !strings.Contains(err.Error(), "roadmap directory") {
		t.Errorf("a bad repository must refuse at startup: %v", err)
	}
}

// TestAnnounceJSONIsOneLine holds the shape a host parses: exactly one
// newline-terminated JSON object carrying the url and the build string.
func TestAnnounceJSONIsOneLine(t *testing.T) {
	var out bytes.Buffer
	if err := announceJSON(&out, "http://127.0.0.1:43127"); err != nil {
		t.Fatal(err)
	}
	line := out.String()
	if strings.Count(line, "\n") != 1 || !strings.HasSuffix(line, "\n") {
		t.Fatalf("announcement must be one newline-terminated line: %q", line)
	}
	var got map[string]string
	if err := json.Unmarshal([]byte(line), &got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got["url"] != "http://127.0.0.1:43127" || got["build"] != build.String() {
		t.Fatalf("announcement = %v", got)
	}
}
