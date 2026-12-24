package main

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestV2CLIReadsLeaveRehearsalsUnchanged(t *testing.T) {
	for _, project := range []struct {
		name, item, queue, detail, needs string
	}{
		{"baab", "agent-mcp-score-creation-from-a-local-file", "stage 1 of 1 (file-backed-score-calls): built [terminus: clean rehearsal-run]", "file: stages/file-backed-score-calls.md", "awaiting acceptance"},
		{"screeningroom", "fullscreen-in-the-client", "2 open of 4", "linked from: look-and-feel pass (look-and-feel-pass) [building]", "nothing needs you"},
	} {
		t.Run(project.name, func(t *testing.T) {
			root := t.TempDir()
			fixture := filepath.Join("..", "..", "internal", "v2", "workspace", "testdata", project.name)
			if err := os.CopyFS(root, os.DirFS(fixture)); err != nil {
				t.Fatal(err)
			}
			t.Chdir(filepath.Join(root, "docs", "future", project.item))
			before := cliTreeHash(t, root)
			for _, command := range []struct {
				args []string
				want string
			}{
				{[]string{"roadmap"}, "building:"},
				{[]string{"queue"}, project.queue},
				{[]string{"needs"}, project.needs},
				{[]string{"show", project.item}, project.detail},
				{[]string{"flags"}, "no flags"},
				{[]string{"metadata"}, "# nothing is declared"},
			} {
				out, err := runCLI(command.args...)
				if err != nil || !strings.Contains(out, command.want) {
					t.Errorf("%v = %q, %v, want %q", command.args, out, err, command.want)
				}
				if after := cliTreeHash(t, root); after != before {
					t.Errorf("%v modified the project tree", command.args)
				}
			}
			for _, command := range []struct {
				args []string
				want string
			}{
				{[]string{"list"}, "ranger roadmap or ranger queue"},
			} {
				if _, err := runCLI(command.args...); err == nil || !strings.Contains(err.Error(), command.want) {
					t.Errorf("%v error = %v, want %q", command.args, err, command.want)
				}
			}
			if after := cliTreeHash(t, root); after != before {
				t.Error("refused commands modified the project tree")
			}
		})
	}
}

// a filter narrows either view and changes nothing it keeps: lane order,
// links, progress and needs come from the whole project.
func TestV2CLIFiltersBothViews(t *testing.T) {
	root := t.TempDir()
	fixture := filepath.Join("..", "..", "internal", "v2", "workspace", "testdata", "baab")
	if err := os.CopyFS(root, os.DirFS(fixture)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	before := cliTreeHash(t, root)
	const score = "agent-mcp-score-creation-from-a-local-file"
	for _, view := range []string{"roadmap", "queue"} {
		whole, err := runCLI(view)
		if err != nil {
			t.Fatal(err)
		}
		if out, err := runCLI(view, "--filter", " "); err != nil || out != whole {
			t.Errorf("%s with an empty filter = %q, %v, want %q", view, out, err, whole)
		}
		out, err := runCLI(view, "--filter", "is:awaiting-acceptance")
		if err != nil || !strings.HasPrefix(out, "building:\n") || strings.Count(out, "  - ") != 1 || !strings.Contains(out, score) {
			t.Errorf("%s narrowed = %q, %v", view, out, err)
		}
		for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
			if !strings.Contains(whole, line+"\n") {
				t.Errorf("%s narrowed says %q, which the whole view does not: %q", view, line, whole)
			}
		}
		if out, err := runCLI(view, "--filter", "tag:nonsense"); err != nil || !strings.HasSuffix(out, "no matching items\n") {
			t.Errorf("%s with no match = %q, %v", view, out, err)
		}
		if out, err := runCLI(view, "--filter", "state:building kin:epic"); err == nil || !strings.Contains(err.Error(), "--filter column 16: kin is not a field") || strings.Contains(out, score) {
			t.Errorf("%s with a bad filter = %q, %v", view, out, err)
		}
	}
	if after := cliTreeHash(t, root); after != before {
		t.Error("filtering modified the project tree")
	}
}

// metadata prints what the files come to, and show, a filter and a saved
// filter read by the same. a file that cannot be read is named on stderr.
func TestV2CLIReadsByTheVocabulary(t *testing.T) {
	root, common := t.TempDir(), t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", common)
	future := filepath.Join(root, "docs", "future")
	local := filepath.Join(future, ".ranger", "metadata.yaml")
	writeCLIFile(t, filepath.Join(common, "ranger", "metadata.yaml"), "tags: [story]\nslots:\n  subsystem:\n    many: [ui, cli]\n  milestone:\n    one: [v0.1.x]\n")
	writeCLIFile(t, filepath.Join(future, ".ranger", "version.yaml"), "version: 2\n")
	writeCLIFile(t, filepath.Join(future, ".ranger", "filters.yaml"), "filters:\n  UI: 'subsystem:ui'\n")
	writeCLIFile(t, local, "slots:\n  milestone:\n    one: [v0.3]\n  source:\n    one: []\n")
	writeCLIFile(t, filepath.Join(future, "probe", "index.md"),
		"---\ntitle: probe\nstate: inbox\ncreated: 2026-12-23\ntags: [story]\nsource: a hallway\nsubsystem: [ui, cli]\nmilestone: v9\n---\n\n- [x] listen\n")
	t.Chdir(root)
	before := cliTreeHash(t, root)
	expect := func(want, wantErr string, args ...string) {
		t.Helper()
		out, errOut, err := runCLIApart(args...)
		if err != nil || out != want || !strings.Contains(errOut, wantErr) || wantErr == "" && errOut != "" {
			t.Errorf("%v = %q, %q, %v, want %q", args, out, errOut, err, want)
		}
	}
	const found = "order: .ranger/order.yaml: not written, lanes run by date\ninbox:\n  - probe [story]\n    0 open of 1\n"
	expect("tags: [story]\nslots:\n  subsystem:\n    many: [ui, cli]\n  milestone:\n    one: [v0.3]\n  source:\n    one: []\n", "", "metadata")
	expect("probe\nstate: inbox\ncreated: 2026-12-23\ntags: story\nsubsystem: ui, cli\nmilestone: v9\nsource: a hallway\n0 open of 1\n\n- [x] listen\n\n", "", "show", "probe")
	for _, view := range []string{"roadmap", "queue"} {
		expect(found, "", view, "--filter", `milestone:v9 source:"a hallway"`)
		expect(found, "", view, "--saved", "UI")
		expect(found, "", view, "--filter", "| tags progress hide:empty")
		expect("order: .ranger/order.yaml: not written, lanes run by date\nno visible items\n", "", view, "--filter", "state:inbox | hide:inbox")
	}

	for _, tt := range []struct{ filter, want string }{
		{"| milestone tags subsystem", "probe [milestone: v9] [story] [subsystem: ui, cli]"},
		{"tag:story | progress source curation", "probe\n    0 open of 1\n    [source: a hallway]"},
		{"|", "probe"},
	} {
		expect(strings.Replace(found, "probe [story]\n    0 open of 1", tt.want, 1), "", "queue", "--filter", tt.filter)
	}
	if _, err := runCLI("queue", "--filter", "tag:story | area"); err == nil || !strings.Contains(err.Error(), "--filter column 13: area is not a field or lane option") {
		t.Errorf("an unknown field = %v", err)
	}

	writeCLIFile(t, local, "slots: [\n")
	expect("tags: [story]\nslots:\n  subsystem:\n    many: [ui, cli]\n  milestone:\n    one: [v0.1.x]\n", local, "metadata")
	expect(found, local, "queue", "--saved", "UI")
	if _, err := runCLI("queue", "--filter", "has:source"); err == nil || !strings.Contains(err.Error(), "has:source is not a condition") {
		t.Errorf("a slot of the unreadable file = %v", err)
	}
	writeCLIFile(t, local, "slots:\n  milestone:\n    one: [v0.3]\n  source:\n    one: []\n")
	if cliTreeHash(t, root) != before {
		t.Error("reading modified the project tree")
	}
}

func TestV2CLISavedFilters(t *testing.T) {
	root := t.TempDir()
	fixture := filepath.Join("..", "..", "internal", "v2", "workspace", "testdata", "baab")
	if err := os.CopyFS(root, os.DirFS(fixture)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	whole, err := runCLI("queue")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := runCLI("queue", "--saved", "Waiting"); err == nil || !strings.Contains(err.Error(), `no filter named "Waiting"`) {
		t.Errorf("a name with no file = %v", err)
	}
	writeCLIFile(t, filepath.Join(root, "docs", "future", ".ranger", "filters.yaml"),
		"filters:\n  Waiting: 'is:awaiting-acceptance | curation tags'\n  Broken: 'kin:epic'\ndefaults:\n  queue: Waiting\n")
	if out, err := runCLI("queue"); err != nil || out != whole {
		t.Errorf("a bare queue followed the default: %q, %v", out, err)
	}
	want, err := runCLI("queue", "--filter", "is:awaiting-acceptance | curation tags")
	if err != nil {
		t.Fatal(err)
	}
	if out, err := runCLI("queue", "--saved", "Waiting"); err != nil || out != want {
		t.Errorf("--saved Waiting = %q, %v, want %q", out, err, want)
	}
	for _, test := range []struct {
		args []string
		want string
	}{
		{[]string{"--saved", "Broken"}, "column 1: kin is not a field"},
		{[]string{"--saved", "waiting"}, "the saved filters are Waiting, Broken"},
		{[]string{"--saved", ""}, "no filter named"},
		{[]string{"--saved", "Waiting", "--filter", "tag:epic"}, "none of the others can be"},
	} {
		if out, err := runCLI(append([]string{"roadmap"}, test.args...)...); err == nil || !strings.Contains(err.Error(), test.want) || strings.Contains(out, "  - ") {
			t.Errorf("roadmap %q = %q, %v", test.args, out, err)
		}
	}
	writeCLIFile(t, filepath.Join(root, "docs", "future", ".ranger", "filters.yaml"), "filters: [Waiting]\n")
	if _, err := runCLI("queue", "--saved", "Waiting"); err == nil || !strings.Contains(err.Error(), "filters.yaml: line 1") {
		t.Errorf("an unreadable file = %v", err)
	}
	if out, err := runCLI("queue", "--filter", "is:awaiting-acceptance | curation tags"); err != nil || out != want {
		t.Errorf("an unreadable file stopped --filter: %q, %v", out, err)
	}
}

func TestV1CaptureStillWorksWithQuotedCommandWord(t *testing.T) {
	root := t.TempDir()
	roadmap := filepath.Join(root, "docs", "future", "roadmap")
	if err := os.MkdirAll(roadmap, 0o755); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	t.Setenv("RANGER_EDITOR", "true")
	if _, err := runCLI("queue", "follow-up"); err == nil {
		t.Fatal("an unquoted command word should reach the command")
	}
	for _, args := range [][]string{{"roadmap"}, {"queue"}, {"needs"}, {"show", "anything"}, {"flags"}, {"metadata"}} {
		if _, err := runCLI(args...); err == nil || !strings.Contains(err.Error(), "uses v1") {
			t.Errorf("%v error = %v", args, err)
		}
	}
	if _, err := runCLI("queue follow-up"); err != nil {
		t.Fatal(err)
	}
	if _, err := runCLI("list"); err != nil {
		t.Fatal(err)
	}
	if _, err := runCLI("state", "queue-follow-up", "researching"); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(filepath.Join(roadmap, "queue-follow-up.md"))
	if err != nil || !bytes.Contains(raw, []byte("title: queue follow-up\nstate: researching\n")) {
		t.Errorf("captured item = %q, error = %v", raw, err)
	}
}

// both lane views say what the order file is when there is something to
// say, and show every lane either way.
func TestV2CLIReportsTheOrderFile(t *testing.T) {
	root := t.TempDir()
	fixture := filepath.Join("..", "..", "internal", "v2", "workspace", "testdata", "screeningroom")
	if err := os.CopyFS(root, os.DirFS(fixture)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	git := func(args ...string) {
		t.Helper()
		if out, err := exec.Command("git", append([]string{"-c", "user.name=test", "-c", "user.email=test@example.com"}, args...)...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}
	git("init")
	git("add", ".")
	git("commit", "-m", "seed")
	const order = "docs/future/.ranger/order.yaml"
	const ranked, second = "mark unwatched leaves a resume card", "fullscreen in the client"
	for _, tt := range []struct {
		name, content, want string
		first               string
	}{
		{"committed", "", "", second},
		{"edited", "- mark-unwatched-leaves-a-resume-card\n", "order: .ranger/order.yaml: unstaged\n", ranked},
		{"unreadable", "not a list", "order: cannot be read, lanes run by date: ", second},
		{"removed", "remove", "order: .ranger/order.yaml: not written, lanes run by date, unstaged\n", second},
	} {
		switch tt.content {
		case "":
		case "remove":
			if err := os.Remove(order); err != nil {
				t.Fatal(err)
			}
		default:
			if err := os.WriteFile(order, []byte(tt.content), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		for _, view := range []string{"roadmap", "queue"} {
			out, err := runCLI(view)
			if err != nil || !strings.HasPrefix(out, tt.want) || (tt.want == "" && strings.Contains(out, "order:")) {
				t.Errorf("%s, %s = %q, %v, want %q", tt.name, view, out, err, tt.want)
			}
			if a, b := strings.Index(out, ranked), strings.Index(out, second); a < 0 || b < 0 || (a < b) != (tt.first == ranked) {
				t.Errorf("%s, %s: pending should open with %q:\n%s", tt.name, view, tt.first, out)
			}
		}
	}
}

func runCLI(args ...string) (string, error) {
	out, _, err := runCLIApart(args...)
	return out, err
}

// runCLIApart keeps what goes to stderr separate.
func runCLIApart(args ...string) (string, string, error) {
	var out, errOut bytes.Buffer
	cmd := newRootCmd()
	cmd.SetArgs(args)
	cmd.SetOut(&out)
	cmd.SetErr(&errOut)
	err := cmd.Execute()
	return out.String(), errOut.String(), err
}

func cliTreeHash(t *testing.T, root string) [sha256.Size]byte {
	t.Helper()
	hash := sha256.New()
	tree := os.DirFS(root)
	err := fs.WalkDir(tree, ".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		fmt.Fprintf(hash, "%q %v\n", path, entry.Type())
		if entry.IsDir() {
			return nil
		}
		raw, err := fs.ReadFile(tree, path)
		if err != nil {
			return err
		}
		fmt.Fprintf(hash, "%x\n", sha256.Sum256(raw))
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return [sha256.Size]byte(hash.Sum(nil))
}

// capture and state work in a v2 project: capture lands a directory with
// v1's skeleton, and state writes index.md alone, never the order file.
func TestV2CaptureAndState(t *testing.T) {
	root := t.TempDir()
	fixture := filepath.Join("..", "..", "internal", "v2", "workspace", "testdata", "screeningroom")
	if err := os.CopyFS(root, os.DirFS(fixture)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	t.Setenv("RANGER_EDITOR", "true")
	if _, err := runCLI("queue follow-up"); err != nil {
		t.Fatal(err)
	}
	index := filepath.Join(root, "docs", "future", "queue-follow-up", "index.md")
	raw, err := os.ReadFile(index)
	if err != nil || !bytes.HasPrefix(raw, []byte("---\ntitle: queue follow-up\nstate: inbox\ncreated: ")) {
		t.Fatalf("captured item = %q, error = %v", raw, err)
	}
	drafts, _ := filepath.Glob(filepath.Join(root, "docs", "future", ".ranger", ".capture-*"))
	if len(drafts) != 0 {
		t.Errorf("finalized draft left behind: %v", drafts)
	}

	order := func() string {
		raw, _ := os.ReadFile(filepath.Join(root, "docs", "future", ".ranger", "order.yaml"))
		return string(raw)
	}
	before := order()
	if _, err := runCLI("state", "queue-follow-up", "pending"); err != nil {
		t.Fatal(err)
	}
	raw, _ = os.ReadFile(index)
	if !bytes.Contains(raw, []byte("state: pending\nsince: ")) || order() != before {
		t.Errorf("state wrote %q and the order changed: %v", raw, order() != before)
	}
	for _, view := range []string{"roadmap", "queue"} {
		if out, err := runCLI(view); err != nil || !strings.Contains(out, "queue follow-up (queue-follow-up)") {
			t.Errorf("%s leaves out an item moved from the Inbox: %q, %v", view, out, err)
		}
	}
	if out, err := runCLI("flags"); err != nil || out != "no flags\n" {
		t.Errorf("flags = %q, %v", out, err)
	}
	if _, err := runCLI("state", "queue-follow-up", "researching"); err == nil {
		t.Error("a v1 state should be refused in a v2 project")
	}
}

// an editor that leaves an anchor in the draft gets a refusal, and the
// draft stays where it was for the operator to fix.
func TestV2CaptureRefusesAnAnchoredDraft(t *testing.T) {
	root := t.TempDir()
	fixture := filepath.Join("..", "..", "internal", "v2", "workspace", "testdata", "screeningroom")
	if err := os.CopyFS(root, os.DirFS(fixture)); err != nil {
		t.Fatal(err)
	}
	t.Chdir(root)
	scratch := t.TempDir()
	const anchored = "---\ntitle: anchored\nstate: inbox\ncreated: 2026-12-02\nx: &a b\n---\n"
	source, editor := filepath.Join(scratch, "anchored.md"), filepath.Join(scratch, "editor")
	if err := os.WriteFile(source, []byte(anchored), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(editor, []byte("#!/bin/sh\ncp '"+source+"' \"$1\"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("RANGER_EDITOR", editor)
	if _, err := runCLI("anchored"); err != nil {
		t.Fatal(err)
	}
	drafts, _ := filepath.Glob(filepath.Join(root, "docs", "future", ".ranger", ".capture-*"))
	if len(drafts) != 1 {
		t.Fatalf("drafts = %v", drafts)
	}
	if raw, _ := os.ReadFile(drafts[0]); string(raw) != anchored {
		t.Errorf("draft = %q", raw)
	}
	if _, err := os.Stat(filepath.Join(root, "docs", "future", "anchored")); !os.IsNotExist(err) {
		t.Errorf("an item landed: %v", err)
	}
}
