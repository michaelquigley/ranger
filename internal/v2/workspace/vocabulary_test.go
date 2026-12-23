package workspace

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/v2/document"
)

const (
	sharedVocabulary = "tags: [epic, story]\nslots:\n  subsystem:\n    many: [ui, cli, server]\n  milestone:\n    one: [v0.1.x, v0.2]\n"
	localVocabulary  = "slots:\n  milestone:\n    one: [v0.3]\n  source:\n    one: [rehearsal]\n"
)

// vocabularies gives the test a shared file of its own and a project, and
// says what the two are read as.
func vocabularies(t *testing.T) (common, local string, read func() (string, []string)) {
	t.Helper()
	config := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", config)
	root := copyFixture(t, "screeningroom")
	return filepath.Join(config, "ranger", "metadata.yaml"), filepath.Join(root, FutureRel, metadataRel), func() (string, []string) {
		t.Helper()
		snap, err := Load(at(t, root))
		if err != nil {
			t.Fatalf("a vocabulary failed the project: %v", err)
		}
		if len(snap.Items) != 3 || len(snap.Project.Flags) != 0 {
			t.Errorf("a vocabulary reached the items: %d items, flags %+v", len(snap.Items), snap.Project.Flags)
		}
		return document.FormatMetadata(snap.Vocabulary), snap.VocabularyProblems
	}
}

func TestProjectVocabularyOverTheSharedOne(t *testing.T) {
	common, local, read := vocabularies(t)
	step := func(name, want string, problems ...string) {
		t.Helper()
		got, found := read()
		if got != want {
			t.Errorf("%s =\n%s\nwant\n%s", name, got, want)
		}
		if len(found) != len(problems) {
			t.Fatalf("%s: problems = %q, want %q", name, found, problems)
		}
		for i, problem := range problems {
			if !strings.Contains(found[i], problem) {
				t.Errorf("%s: problem = %q, want %q", name, found[i], problem)
			}
		}
	}
	step("neither file", "")
	writeFixtureFile(t, common, sharedVocabulary)
	step("shared alone", sharedVocabulary)

	writeFixtureFile(t, local, localVocabulary)
	step("a slot replaced where it stands and one added",
		"tags: [epic, story]\nslots:\n  subsystem:\n    many: [ui, cli, server]\n  milestone:\n    one: [v0.3]\n  source:\n    one: [rehearsal]\n")
	writeFixtureFile(t, local, "tags: []\nslots:\n  subsystem:\n    one: [ui]\n")
	step("the whole declaration is replaced, and tags by an empty list",
		"tags: []\nslots:\n  subsystem:\n    one: [ui]\n  milestone:\n    one: [v0.1.x, v0.2]\n")

	// opting out leaves the shared file unread, broken or not.
	const alone = "slots:\n  milestone:\n    one: [v0.3]\n  source:\n    one: [rehearsal]\n"
	writeFixtureFile(t, common, "tags: [epic\n")
	writeFixtureFile(t, local, "inherit: false\n"+localVocabulary)
	step("opted out", alone)
	writeFixtureFile(t, local, localVocabulary)
	step("shared broken", alone, common)
	writeFixtureFile(t, local, "inherit: false\nslots: [\n")
	step("both broken", "", local, common)
	writeFixtureFile(t, common, sharedVocabulary)
	step("local broken takes its opt-out with it", sharedVocabulary, local)
}

// a link in the project is refused like any other there. the shared file is
// the operator's, and may be a link into their own dotfiles.
func TestVocabularyLinks(t *testing.T) {
	common, local, read := vocabularies(t)
	outside := filepath.Join(t.TempDir(), "metadata.yaml")
	writeFixtureFile(t, outside, "tags: [spike]\n")
	if err := os.Symlink(outside, local); err != nil {
		t.Fatal(err)
	}
	if text, problems := read(); text != "" || len(problems) != 1 || !strings.Contains(problems[0], local) || !strings.Contains(problems[0], future.ErrSymlink.Error()) {
		t.Errorf("linked project file = %q, %q", text, problems)
	}
	if err := os.Remove(local); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(common), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, common); err != nil {
		t.Fatal(err)
	}
	if text, problems := read(); text != "tags: [spike]\n" || problems != nil {
		t.Errorf("linked shared file = %q, %q", text, problems)
	}
}

// a field written in the other shape has no value to match, and the filters
// that name a slot follow its declaration.
func TestFiltersFollowTheVocabulary(t *testing.T) {
	root := copyFixture(t, "screeningroom")
	metadata := filepath.Join(root, FutureRel, metadataRel)
	writeFixtureFile(t, filepath.Join(root, index("listed")), "---\ntitle: listed\nstate: inbox\ncreated: 2026-12-02\nsubsystem: [ui, cli]\n---\n")
	matching := func(expression string) string {
		t.Helper()
		snap, err := Load(at(t, root))
		if err != nil {
			t.Fatal(err)
		}
		parsed, problem := ParseSaved(expression, snap.Vocabulary)
		if problem != nil {
			return problem.Message
		}
		found := snap.Matching(parsed)
		if !slices.Contains(found, "listed") {
			return ""
		}
		return "listed"
	}
	expect := func(step string, want map[string]string) {
		t.Helper()
		for expression, answer := range want {
			if got := matching(expression); !strings.HasPrefix(got, answer) || answer == "" && got != "" {
				t.Errorf("%s: %s = %q, want %q", step, expression, got, answer)
			}
		}
	}
	expect("undeclared", map[string]string{"subsystem:ui": "subsystem is not a field", "has:subsystem": "has:subsystem is not"})
	writeFixtureFile(t, metadata, "slots: {subsystem: {many: []}}\n")
	expect("many", map[string]string{"subsystem:cli": "listed", "subsystem:server": "", "has:subsystem": "listed", "no:subsystem": ""})
	writeFixtureFile(t, metadata, "slots: {subsystem: {one: []}}\n")
	expect("one", map[string]string{"subsystem:cli": "", "has:subsystem": "", "no:subsystem": "listed"})

	// a save is judged by the declaration there is now, and the file keeps a
	// filter whose slot has gone.
	saved := func() FilterFile { return LoadFilters(at(t, root)) }
	if err := SaveFilter(at(t, root), "UI", "subsystem:ui", saved().Version); err != nil {
		t.Fatal(err)
	}
	writeFixtureFile(t, metadata, "slots: {}\n")
	if err := SaveFilter(at(t, root), "CLI", "subsystem:cli", saved().Version); err == nil || !strings.Contains(err.Error(), "subsystem is not a field") {
		t.Errorf("saving over a slot that is gone = %v", err)
	}
	if err := SaveFilter(at(t, root), "Words", "listed", saved().Version); err != nil || len(saved().Entries) != 2 || saved().Entries[0].Expression != "subsystem:ui" {
		t.Errorf("saved filters = %+v, %v", saved(), err)
	}
}
