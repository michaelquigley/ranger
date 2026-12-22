package main

import (
	"context"
	"errors"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/api"
	"github.com/michaelquigley/ranger/internal/config"
	"github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/server"
)

// linked lays out the motivating case in disposable sibling checkouts:
// zrok's docs/future links to future/ directly under zrok-meta, with the
// link's trailing slash. both are repositories with everything committed.
type linked struct {
	zrok, meta, target string
}

func newLinked(t *testing.T, files map[string]string) linked {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not installed")
	}
	parent := t.TempDir()
	l := linked{zrok: filepath.Join(parent, "zrok"), meta: filepath.Join(parent, "zrok-meta")}
	l.target = filepath.Join(l.meta, "future")
	writeCLIFile(t, filepath.Join(l.zrok, "main.go"), "package main\n")
	writeCLIFile(t, filepath.Join(l.zrok, "cmd", "zrok", "main.go"), "package main\n")
	writeCLIFile(t, filepath.Join(l.meta, "README.md"), "meta\n")
	for rel, content := range files {
		writeCLIFile(t, filepath.Join(l.target, filepath.FromSlash(rel)), content)
	}
	linkCLIPath(t, "../../zrok-meta/future/", filepath.Join(l.zrok, "docs", "future"))
	for _, root := range []string{l.zrok, l.meta} {
		l.git(t, root, "init")
		l.git(t, root, "config", "user.email", "test@example.com")
		l.git(t, root, "config", "user.name", "test")
		l.git(t, root, "add", ".")
		l.git(t, root, "commit", "-m", "seed")
	}
	return l
}

func (linked) git(t *testing.T, root string, args ...string) string {
	t.Helper()
	out, err := exec.Command("git", append([]string{"-C", root}, args...)...).CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return string(out)
}

// changes is the metadata checkout's own view of what is uncommitted.
func (l linked) changes(t *testing.T) string {
	t.Helper()
	return l.git(t, l.meta, "status", "--porcelain", "--untracked-files=all")
}

// served builds the shared mux over zrok, under the mega-style name, and
// a healthy ordinary project beside it.
func (l linked) served(t *testing.T) (*httptest.Server, *api.Client) {
	t.Helper()
	other := t.TempDir()
	writeCLIFile(t, filepath.Join(other, "docs", "future", "roadmap", "fine.md"), "---\ntitle: fine\nstate: inbox\n---\n")
	cfg := &config.Config{Default: "67e697f6c8dd470f", Projects: []config.ProjectRef{
		{Name: "67e697f6c8dd470f", Root: l.zrok}, {Name: "other", Root: other},
	}}
	mux, err := buildMux(server.NewProjects(func() (*config.Config, error) { return cfg, nil }))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	client, err := api.NewClient(srv.URL + "/api/v1")
	if err != nil {
		t.Fatal(err)
	}
	return srv, client
}

func status(t *testing.T, srv *httptest.Server, path string) int {
	t.Helper()
	resp, err := http.Get(srv.URL + path)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	return resp.StatusCode
}

const zrokID = "67e697f6c8dd470f"

func TestLinkedV1FromTheCodeCheckout(t *testing.T) {
	l := newLinked(t, map[string]string{
		"roadmap/first.md":   "---\ntitle: first\nstate: inbox\n---\n\n![shot](shot.png)\n",
		"roadmap/second.md":  "---\ntitle: second\nstate: inbox\n---\n",
		"roadmap/order.yaml": "inbox:\n  - first.md\n",
		"roadmap/shot.png":   "png",
	})
	if err := os.Symlink(filepath.Join(l.meta, "README.md"), filepath.Join(l.target, "roadmap", "readme.png")); err != nil {
		t.Fatal(err)
	}

	// the CLI, from a subdirectory of the code checkout.
	t.Chdir(filepath.Join(l.zrok, "cmd", "zrok"))
	t.Setenv("RANGER_EDITOR", "true")
	if _, err := runCLI("list"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(l.target, "roadmap", ".ranger", "order.yaml")); err != nil {
		t.Errorf("the legacy order move did not happen in zrok-meta: %v", err)
	}
	if _, err := runCLI("third", "idea"); err != nil {
		t.Fatal(err)
	}
	if _, err := runCLI("state", "second", "horizon"); err != nil {
		t.Fatal(err)
	}
	if _, err := runCLI("roadmap"); err == nil || !strings.Contains(err.Error(), "uses v1") {
		t.Errorf("v2 read in a v1 project = %v", err)
	}
	changes := l.changes(t)
	for _, want := range []string{"future/roadmap/third-idea.md", "future/roadmap/second.md", "future/roadmap/.ranger/order.yaml"} {
		if !strings.Contains(changes, want) {
			t.Errorf("zrok-meta changes lack %s:\n%s", want, changes)
		}
	}
	if code := l.git(t, l.zrok, "status", "--porcelain"); code != "" {
		t.Errorf("zrok changed:\n%s", code)
	}

	srv, client := l.served(t)
	ctx := context.Background()
	if code := status(t, srv, "/api/v1/projects/"+zrokID+"/v2/project"); code != http.StatusBadRequest {
		t.Errorf("embedded convention probe = %d, want 400", code)
	}
	for path, want := range map[string]int{
		"/roadmap/" + zrokID + "/shot.png":           http.StatusOK,
		"/future/" + zrokID + "/roadmap/shot.png":    http.StatusOK,
		"/roadmap/" + zrokID + "/readme.png":         http.StatusNotFound,
		"/roadmap/" + zrokID + "/.ranger/order.yaml": http.StatusNotFound,
	} {
		if code := status(t, srv, path); code != want {
			t.Errorf("GET %s = %d, want %d", path, code, want)
		}
	}
	res, err := client.GetBoard(ctx, api.GetBoardParams{Project: zrokID})
	board, ok := res.(*api.Board)
	if err != nil || !ok {
		t.Fatalf("board = %#v, %v", res, err)
	}
	if !board.Dirty.Value {
		t.Error("the board should be dirty with uncommitted changes in zrok-meta")
	}
	var first api.Card
	for _, card := range board.Lanes[0].Cards {
		if card.Filename == "first.md" {
			first = card
		}
	}
	if first.Dirty.Value {
		t.Errorf("first.md is committed: %+v", first.Dirty)
	}

	// a stale edit conflicts, a fresh one lands in zrok-meta.
	stale := &api.SaveContentReq{Content: "---\ntitle: first\nstate: inbox\n---\nedited\n", ExpectedHash: "stale", ExpectedOrderVersion: board.OrderVersion}
	if res, err := client.SaveContent(ctx, stale, api.SaveContentParams{Project: zrokID, Filename: "first.md"}); err != nil {
		t.Fatal(err)
	} else if _, ok := res.(*api.Conflict); !ok {
		t.Errorf("stale save = %#v", res)
	}
	stale.ExpectedHash = first.Hash
	if _, err := client.SaveContent(ctx, stale, api.SaveContentParams{Project: zrokID, Filename: "first.md"}); err != nil {
		t.Fatal(err)
	}
	res, _ = client.GetBoard(ctx, api.GetBoardParams{Project: zrokID})
	board = res.(*api.Board)
	reorder := &api.ReorderLaneReq{Filenames: []string{"third-idea.md", "first.md"}, ExpectedVersion: board.OrderVersion}
	if _, err := client.ReorderLane(ctx, reorder, api.ReorderLaneParams{Project: zrokID, Lane: api.StateInbox}); err != nil {
		t.Fatal(err)
	}
	res, _ = client.GetBoard(ctx, api.GetBoardParams{Project: zrokID})
	board = res.(*api.Board)
	var third api.Card
	for _, card := range board.Lanes[0].Cards {
		if card.Filename == "third-idea.md" {
			third = card
		}
	}
	del := &api.DeleteItemReq{ExpectedHash: third.Hash, ExpectedOrderVersion: board.OrderVersion}
	if _, err := client.DeleteItem(ctx, del, api.DeleteItemParams{Project: zrokID, Filename: "third-idea.md"}); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(l.target, "roadmap", "third-idea.md")); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("deleted item still present: %v", err)
	}
	if info, err := os.Lstat(filepath.Join(l.zrok, "docs", "future")); err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Errorf("the link did not survive: %v", err)
	}
	changes = l.changes(t)
	if !strings.Contains(changes, " M future/roadmap/first.md") {
		t.Errorf("the board edit is not in zrok-meta:\n%s", changes)
	}
}

func TestLinkedV2FromTheCodeCheckout(t *testing.T) {
	l := newLinked(t, map[string]string{
		".ranger/version.yaml": "version: 2\n",
		".ranger/order.yaml":   "- kept\n- doomed\n",
		"kept/index.md":        "---\ntitle: kept\nstate: pending\ncreated: 2026-12-21\n---\n",
		"kept/shot.png":        "png",
		"doomed/index.md":      "---\ntitle: doomed\nstate: inbox\ncreated: 2026-12-21\n---\n",
		"roadmap/legacy.md":    "---\ntitle: legacy\nstate: inbox\n---\n",
		"unrelated/notes.txt":  "not an item\n",
	})
	unrelated := filepath.Join(l.meta, "outside.txt")
	writeCLIFile(t, unrelated, "outside the scope\n")
	writeCLIFile(t, filepath.Join(l.zrok, "main.go"), "package main // code-only change\n")

	t.Chdir(filepath.Join(l.zrok, "cmd", "zrok"))
	t.Setenv("RANGER_EDITOR", "true")
	if _, err := runCLI("captured", "here"); err != nil {
		t.Fatal(err)
	}
	if _, err := runCLI("state", "captured-here", "horizon"); err != nil {
		t.Fatal(err)
	}
	if out, err := runCLI("show", "captured-here"); err != nil || !strings.Contains(out, "state: horizon") {
		t.Errorf("show = %q, %v", out, err)
	}

	srv, client := l.served(t)
	ctx := context.Background()
	if code := status(t, srv, "/api/v1/projects/"+zrokID+"/v2/project"); code != http.StatusOK {
		t.Errorf("embedded convention probe = %d, want 200", code)
	}
	for path, want := range map[string]int{
		"/future/" + zrokID + "/kept/shot.png":          http.StatusOK,
		"/future/" + zrokID + "/.ranger/version.yaml":   http.StatusNotFound,
		"/future/" + zrokID + "/../zrok-meta/README.md": http.StatusNotFound,
	} {
		if code := status(t, srv, path); code != want {
			t.Errorf("GET %s = %d, want %d", path, code, want)
		}
	}

	project := readProject(t, client)
	if !project.Items["captured-here"].Git.Value.New || project.Items["kept"].Git.Value != (api.V2GitMark{}) {
		t.Errorf("marks: captured %+v, kept %+v", project.Items["captured-here"].Git, project.Items["kept"].Git)
	}
	index, err := client.GetProjects(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !index.Projects[0].Dirty.Value {
		t.Errorf("index = %+v", index.Projects[0])
	}

	kept := project.Items["kept"]
	edit := &api.SaveV2ContentReq{Content: "---\ntitle: kept\nstate: pending\ncreated: 2026-12-21\n---\nedited\n", ExpectedHash: "stale"}
	if res, err := client.SaveV2Content(ctx, edit, api.SaveV2ContentParams{Project: zrokID, Slug: "kept"}); err != nil {
		t.Fatal(err)
	} else if _, ok := res.(*api.Conflict); !ok {
		t.Errorf("stale save = %#v", res)
	}
	edit.ExpectedHash = kept.Hash
	if _, err := client.SaveV2Content(ctx, edit, api.SaveV2ContentParams{Project: zrokID, Slug: "kept"}); err != nil {
		t.Fatal(err)
	}
	place := &api.SetV2StateReq{
		State: api.V2StatePending, ExpectedHash: project.Items["captured-here"].Hash,
		Place: api.NewOptV2Placement(api.V2Placement{Neighbor: "kept", Side: api.V2PlacementSideBefore, ExpectedVersion: project.Order.Version.Value}),
	}
	if res, err := client.SetV2State(ctx, place, api.SetV2StateParams{Project: zrokID, Slug: "captured-here"}); err != nil {
		t.Fatal(err)
	} else if _, ok := res.(*api.V2Project); !ok {
		t.Fatalf("placement = %#v", res)
	}
	save := &api.SaveV2FilterReq{Name: "mine", Expression: "kept", ExpectedVersion: document.VersionAbsent}
	if res, err := client.SaveV2Filter(ctx, save, api.SaveV2FilterParams{Project: zrokID}); err != nil {
		t.Fatal(err)
	} else if _, ok := res.(*api.V2Project); !ok {
		t.Fatalf("saved filter = %#v", res)
	}
	project = readProject(t, client)
	del := &api.DeleteV2ItemReq{
		ExpectedHash:         project.Items["doomed"].Hash,
		ExpectedOrderVersion: project.Order.Version.Value,
	}
	if _, err := client.DeleteV2Item(ctx, del, api.DeleteV2ItemParams{Project: zrokID, Slug: "doomed"}); err != nil {
		t.Fatal(err)
	}
	project = readProject(t, client)
	if project.Items["kept"].Git.Value != (api.V2GitMark{Unstaged: true}) || !project.Order.Git.Value.Unstaged {
		t.Errorf("marks after edits: kept %+v, order %+v", project.Items["kept"].Git, project.Order.Git)
	}

	if raw, err := os.ReadFile(filepath.Join(l.target, ".ranger", "order.yaml")); err != nil || string(raw) != "- captured-here\n- kept\n" {
		t.Errorf("order in zrok-meta = %q, %v", raw, err)
	}
	want := map[string]bool{
		" M future/.ranger/order.yaml":     true,
		" M future/kept/index.md":          true,
		" D future/doomed/index.md":        true,
		"?? future/.ranger/filters.yaml":   true,
		"?? future/captured-here/index.md": true,
		"?? outside.txt":                   true,
	}
	for _, line := range strings.Split(strings.TrimSuffix(l.changes(t), "\n"), "\n") {
		if !want[line] {
			t.Errorf("unexpected change in zrok-meta: %q", line)
		}
		delete(want, line)
	}
	for line := range want {
		t.Errorf("missing change in zrok-meta: %q", line)
	}
	if raw, err := os.ReadFile(unrelated); err != nil || string(raw) != "outside the scope\n" {
		t.Errorf("unrelated bytes changed: %q, %v", raw, err)
	}
	if target, err := os.Readlink(filepath.Join(l.zrok, "docs", "future")); err != nil || target != "../../zrok-meta/future/" {
		t.Errorf("link = %q, %v", target, err)
	}

	// the outside file and the code change never mark the project: commit
	// the roadmap's changes alone and it reads clean.
	l.git(t, l.meta, "add", "future")
	l.git(t, l.meta, "commit", "-m", "roadmap")
	if index, err := client.GetProjects(ctx); err != nil || index.Projects[0].Dirty.Value {
		t.Errorf("index after commit = %+v, %v", index, err)
	}
	// staged marks come from the same worktree.
	writeCLIFile(t, filepath.Join(l.target, "kept", "index.md"), "---\ntitle: kept\nstate: pending\ncreated: 2026-12-21\n---\nstaged\n")
	l.git(t, l.meta, "add", "future/kept/index.md")
	if got := readProject(t, client).Items["kept"].Git.Value; got != (api.V2GitMark{Staged: true}) {
		t.Errorf("staged mark = %+v", got)
	}
}

func readProject(t *testing.T, client *api.Client) *api.V2Project {
	t.Helper()
	res, err := client.GetV2Project(context.Background(), api.GetV2ProjectParams{Project: zrokID})
	project, ok := res.(*api.V2Project)
	if err != nil || !ok {
		t.Fatalf("v2 project = %#v, %v", res, err)
	}
	return project
}

// a target without git still works, with the marks omitted.
func TestLinkedTargetWithoutGit(t *testing.T) {
	l := newLinked(t, map[string]string{".ranger/version.yaml": "version: 2\n", "kept/index.md": "---\ntitle: kept\nstate: inbox\ncreated: 2026-12-21\n---\n"})
	if err := os.RemoveAll(filepath.Join(l.meta, ".git")); err != nil {
		t.Fatal(err)
	}
	_, client := l.served(t)
	project := readProject(t, client)
	if project.Items["kept"].Git.Set {
		t.Errorf("mark without git = %+v", project.Items["kept"].Git)
	}
	if index, err := client.GetProjects(context.Background()); err != nil || index.Projects[0].Dirty.Set || !index.Projects[0].Available {
		t.Errorf("index = %+v, %v", index, err)
	}
}

// a broken link fails zrok alone, writes nothing and recovers once the
// target is back, on the same server.
func TestLinkedBreaksAndRecovers(t *testing.T) {
	l := newLinked(t, map[string]string{
		".ranger/version.yaml": "version: 2\n",
		"kept/index.md":        "---\ntitle: kept\nstate: inbox\ncreated: 2026-12-21\n---\n",
		"kept/shot.png":        "png",
		"roadmap/shot.png":     "png",
	})
	srv, client := l.served(t)
	ctx := context.Background()
	files := []string{"/future/" + zrokID + "/kept/shot.png", "/roadmap/" + zrokID + "/shot.png"}
	check := func(broken bool) {
		t.Helper()
		probe, file := http.StatusOK, http.StatusOK
		if broken {
			probe, file = http.StatusInternalServerError, http.StatusNotFound
		}
		if code := status(t, srv, "/api/v1/projects/"+zrokID+"/v2/project"); code != probe {
			t.Errorf("probe = %d, want %d", code, probe)
		}
		for _, path := range files {
			if code := status(t, srv, path); code != file {
				t.Errorf("GET %s = %d, want %d", path, code, file)
			}
		}
		index, err := client.GetProjects(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if index.Projects[0].Available == broken || !index.Projects[1].Available {
			t.Errorf("index = %+v", index.Projects)
		}
		if broken && !strings.Contains(index.Projects[0].Error.Value, filepath.Join(l.zrok, "docs", "future")) {
			t.Errorf("the error does not name the link: %q", index.Projects[0].Error.Value)
		}
		if res, err := client.GetBoard(ctx, api.GetBoardParams{Project: "other"}); err != nil {
			t.Errorf("the other project = %#v, %v", res, err)
		}
	}
	check(false)

	aside := filepath.Join(l.meta, "future-aside")
	if err := os.Rename(l.target, aside); err != nil {
		t.Fatal(err)
	}
	check(true)
	t.Chdir(l.zrok)
	t.Setenv("RANGER_EDITOR", "true")
	for _, args := range [][]string{{"roadmap"}, {"list"}, {"while", "broken"}} {
		if _, err := runCLI(args...); err == nil || !strings.Contains(err.Error(), "docs/future: link cannot be followed") {
			t.Errorf("%v = %v", args, err)
		}
	}
	if _, err := client.CaptureV2Item(ctx, &api.CaptureV2ItemReq{Title: "while broken"}, api.CaptureV2ItemParams{Project: zrokID}); err == nil {
		t.Error("capture over HTTP succeeded with the link broken")
	}
	if _, err := client.CreateItem(ctx, &api.CreateItemReq{Title: "while broken"}, api.CreateItemParams{Project: zrokID}); err == nil {
		t.Error("v1 capture over HTTP succeeded with the link broken")
	}
	if _, err := os.Lstat(l.target); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("something recreated the target: %v", err)
	}
	if out := l.git(t, l.zrok, "status", "--porcelain", "--untracked-files=all"); out != "" {
		t.Errorf("zrok changed:\n%s", out)
	}

	if err := os.Rename(aside, l.target); err != nil {
		t.Fatal(err)
	}
	check(false)
}

// a nested project with a dangling link names that link and never falls
// through to the enclosing project's roadmap.
func TestNestedDanglingLinkCapture(t *testing.T) {
	parent := t.TempDir()
	writeCLIFile(t, filepath.Join(parent, "docs", "future", "roadmap", "fine.md"), "---\ntitle: fine\nstate: inbox\n---\n")
	nested := filepath.Join(parent, "nested")
	link := filepath.Join(nested, "docs", "future")
	linkCLIPath(t, "../../missing/future/", link)
	start := filepath.Join(nested, "src")
	if err := os.MkdirAll(start, 0o755); err != nil {
		t.Fatal(err)
	}
	before := treeOf(t, parent)
	t.Chdir(start)
	t.Setenv("RANGER_EDITOR", "true")
	if _, err := runCLI("Nested capture check"); err == nil || !strings.Contains(err.Error(), link+": ") {
		t.Errorf("err = %v, want one naming %s", err, link)
	}
	if after := treeOf(t, parent); after != before {
		t.Errorf("the tree changed:\n%s\nwant:\n%s", after, before)
	}
}

// a project that has never had docs/future keeps its first capture.
func TestFirstCaptureStillCreatesTheRoadmap(t *testing.T) {
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	t.Setenv("RANGER_EDITOR", "true")
	if _, err := runCLI("first", "idea"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "docs", "future", "roadmap", "first-idea.md")); err != nil {
		t.Error(err)
	}
}

// treeOf lists every path under root with a regular file's bytes, without
// following links.
func treeOf(t *testing.T, root string) string {
	t.Helper()
	var tree strings.Builder
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		tree.WriteString(path + " " + entry.Type().String() + "\n")
		if entry.Type().IsRegular() {
			raw, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			tree.Write(raw)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return tree.String()
}
