package workspace

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

const (
	lookAndFeel = "look-and-feel-pass"
	fullscreen  = "fullscreen-in-the-client"
	unwatched   = "mark-unwatched-leaves-a-resume-card"
	score       = "agent-mcp-score-creation-from-a-local-file"
)

// tree reads every file under root, so a test can assert that a gesture
// changed exactly the files that express it and left every other byte.
func tree(t *testing.T, root string) map[string]string {
	t.Helper()
	files := map[string]string{}
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		relative, _ := filepath.Rel(root, path)
		files[filepath.ToSlash(relative)] = string(raw)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

// assertTree compares the tree to before with the expected changes applied.
// a change to "" with deleted set means the file is gone.
func assertTree(t *testing.T, root string, before map[string]string, changed map[string]string, deleted ...string) {
	t.Helper()
	want := map[string]string{}
	for path, data := range before {
		want[path] = data
	}
	for path, data := range changed {
		want[path] = data
	}
	for _, path := range deleted {
		delete(want, path)
	}
	got := tree(t, root)
	for path, data := range want {
		if got[path] != data {
			t.Errorf("%s =\n%q\nwant\n%q", path, got[path], data)
		}
	}
	for path := range got {
		if _, ok := want[path]; !ok {
			t.Errorf("unexpected file %s", path)
		}
	}
}

func fixedToday(t *testing.T, date string) {
	t.Helper()
	previous := today
	today = func() string { return date }
	t.Cleanup(func() { today = previous })
}

func gestureFixture(t *testing.T, name string) (string, *Snapshot, map[string]string) {
	t.Helper()
	fixedToday(t, "2026-11-30")
	root := copyFixture(t, name)
	snap, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	return root, snap, tree(t, root)
}

func index(slug string) string { return "docs/future/" + slug + "/index.md" }

const (
	roadmapRel = "docs/future/.ranger/roadmap.yaml"
	queueRel   = "docs/future/.ranger/queue.yaml"
)

func TestStateChangeWritesOneFile(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	if err := Transition(at(t, root), unwatched, model.Horizon, snap.Items[unwatched].Hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index(unwatched): `---
title: mark unwatched leaves a resume card
kind: defect
state: horizon
since: 2026-11-30
created: 2026-10-15
---

Remove the Resume card when the movie is marked unwatched.
`})
	after, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	if item := after.Items[unwatched]; item.Since != "2026-11-30" || len(item.Diagnostics) != 0 {
		t.Errorf("since does not read back: %q, %v", item.Since, item.Diagnostics)
	}
}

func TestMoveBackToInboxKeepsViewLines(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	place := &Placement{View: model.Queue, Anchor: document.Anchor{Before: lookAndFeel}, ExpectedVersion: snap.Queue.Version}
	if err := Transition(at(t, root), fullscreen, model.Inbox, snap.Items[fullscreen].Hash, place); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index(fullscreen): `---
title: fullscreen in the client
kind: story
state: inbox
since: 2026-11-30
created: 2026-10-15
requires:
  - dfw:window-fullscreen
---

Make the fullscreen action work from the client.
`})
}

func TestRepeatingTheCurrentStateWritesNothing(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	fixedToday(t, "2026-12-05")
	if err := Transition(at(t, root), fullscreen, model.Pending, snap.Items[fullscreen].Hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, nil)
}

// inboxItem adds an item to the Inbox and reloads, so the snapshot and the
// tree both include it.
func inboxItem(t *testing.T, root string) (*Snapshot, map[string]string) {
	t.Helper()
	writeFixtureFile(t, filepath.Join(root, index("new-idea")), "---\ntitle: new idea\nstate: inbox\ncreated: 2026-11-29\n---\n")
	snap, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	return snap, tree(t, root)
}

func TestDragOutOfInboxPlacesInOneView(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	snap, before := inboxItem(t, root)
	place := &Placement{View: model.Queue, Anchor: document.Anchor{Before: fullscreen}, ExpectedVersion: snap.Queue.Version}
	if err := Transition(at(t, root), "new-idea", model.Pending, snap.Items["new-idea"].Hash, place); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{
		index("new-idea"): "---\ntitle: new idea\nstate: pending\nsince: 2026-11-30\ncreated: 2026-11-29\n---\n",
		queueRel:          "- look-and-feel-pass\n- new-idea\n- fullscreen-in-the-client\n- mark-unwatched-leaves-a-resume-card\n",
	})
}

func TestBuildingTakesNoPosition(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	snap, before := inboxItem(t, root)

	// a new line goes to the end, whatever the anchor says.
	place := &Placement{View: model.Roadmap, Anchor: document.Anchor{Before: lookAndFeel}, ExpectedVersion: snap.Roadmap.Version}
	if err := Transition(at(t, root), "new-idea", model.Building, snap.Items["new-idea"].Hash, place); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{
		index("new-idea"): "---\ntitle: new idea\nstate: building\nsince: 2026-11-30\ncreated: 2026-11-29\n---\n",
		roadmapRel:        "- look-and-feel-pass\n- new-idea\n",
	})

	// a line the view already holds stays where it is.
	snap, before = reload(t, root)
	place = &Placement{View: model.Queue, Anchor: document.Anchor{Before: lookAndFeel}, ExpectedVersion: snap.Queue.Version}
	if err := Transition(at(t, root), unwatched, model.Evaluating, snap.Items[unwatched].Hash, place); err != nil {
		t.Fatal(err)
	}
	if got := tree(t, root)[queueRel]; got != before[queueRel] {
		t.Errorf("queue.yaml moved a held line into Evaluating:\n%s", got)
	}
}

func reload(t *testing.T, root string) (*Snapshot, map[string]string) {
	t.Helper()
	snap, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	return snap, tree(t, root)
}

func TestAMoveChangesOneLinesPosition(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	if err := Place(at(t, root), model.Queue, unwatched, document.Anchor{Before: fullscreen}, snap.Queue.Version); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{
		queueRel: "- look-and-feel-pass\n- mark-unwatched-leaves-a-resume-card\n- fullscreen-in-the-client\n",
	})
}

func TestRemovingTheLastEntryKeepsComments(t *testing.T) {
	root, snap, before := gestureFixture(t, "baab")
	if err := Unplace(at(t, root), model.Queue, score, snap.Queue.Version); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{queueRel: "# Studio handoffs\n"})
	after, err := Load(at(t, root))
	if err != nil || after.Queue.Err != nil || len(after.Queue.Entries) != 0 {
		t.Fatalf("emptied queue: %+v, %v", after.Queue, err)
	}
}

func TestAWriteToAFlowViewLeavesOnePerLine(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	writeFixtureFile(t, filepath.Join(root, roadmapRel), "[look-and-feel-pass]\n")
	snap, before := reload(t, root)
	if err := Place(at(t, root), model.Roadmap, fullscreen, document.Anchor{}, snap.Roadmap.Version); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{roadmapRel: "- look-and-feel-pass\n- fullscreen-in-the-client\n"})
}

func TestAnAbsentViewIsCreated(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	if err := os.Remove(filepath.Join(root, roadmapRel)); err != nil {
		t.Fatal(err)
	}
	snap, before := reload(t, root)
	if snap.Roadmap.Version != shared.VersionAbsent {
		t.Fatalf("version = %q", snap.Roadmap.Version)
	}
	if err := Place(at(t, root), model.Roadmap, fullscreen, document.Anchor{}, shared.VersionAbsent); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{roadmapRel: "- fullscreen-in-the-client\n"})
}

func TestStaleGuardsRefuseWithNothingWritten(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	hash := snap.Items[fullscreen].Hash
	place := &Placement{View: model.Queue, ExpectedVersion: "stale"}
	for name, gesture := range map[string]func() error{
		"state, stale hash":  func() error { return Transition(at(t, root), fullscreen, model.Horizon, "stale", nil) },
		"state, stale view":  func() error { return Transition(at(t, root), fullscreen, model.Horizon, hash, place) },
		"place, stale view":  func() error { return Place(at(t, root), model.Queue, fullscreen, document.Anchor{}, "stale") },
		"remove, stale view": func() error { return Unplace(at(t, root), model.Queue, fullscreen, "stale") },
		"save, stale hash":   func() error { return SaveContent(at(t, root), fullscreen, []byte("x"), "stale") },
		"delete, stale hash": func() error {
			return Delete(at(t, root), fullscreen, "stale", snap.Roadmap.Version, snap.Queue.Version)
		},
		"delete, stale view": func() error { return Delete(at(t, root), fullscreen, hash, snap.Roadmap.Version, "stale") },
		"absent expected, file present": func() error {
			return Place(at(t, root), model.Queue, fullscreen, document.Anchor{}, shared.VersionAbsent)
		},
	} {
		t.Run(name, func(t *testing.T) {
			var conflict *shared.ConflictError
			if err := gesture(); !errors.As(err, &conflict) {
				t.Fatalf("err = %v, want a conflict", err)
			}
			assertTree(t, root, before, nil)
		})
	}
}

func TestRefusalsWriteNothing(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	writeFixtureFile(t, filepath.Join(root, index("flow")), "---\n{title: flow, state: inbox, created: 2026-11-01}\n---\n")
	writeFixtureFile(t, filepath.Join(root, roadmapRel), "- [broken\n")
	snap, before := reload(t, root)
	for name, gesture := range map[string]func() error{
		"flow mapping": func() error { return Transition(at(t, root), "flow", model.Horizon, snap.Items["flow"].Hash, nil) },
		"unreadable view": func() error {
			return Place(at(t, root), model.Roadmap, fullscreen, document.Anchor{}, snap.Roadmap.Version)
		},
		"anchor not in the view": func() error {
			return Place(at(t, root), model.Queue, fullscreen, document.Anchor{Before: "nowhere"}, snap.Queue.Version)
		},
		"no such item": func() error { return Place(at(t, root), model.Queue, "nowhere", document.Anchor{}, snap.Queue.Version) },
	} {
		t.Run(name, func(t *testing.T) {
			var refusal *Refusal
			if err := gesture(); !errors.As(err, &refusal) {
				t.Fatalf("err = %v, want a refusal", err)
			}
			assertTree(t, root, before, nil)
		})
	}
}

func TestSaveContentIsVerbatimWithNoSideEffects(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	content := "---\ntitle: fullscreen in the client\nstate: building\ncreated: 2026-10-15\n---\nhand edit\n"
	if err := SaveContent(at(t, root), fullscreen, []byte(content), snap.Items[fullscreen].Hash); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index(fullscreen): content})
}

func TestDeleteRemovesTheWholeItemAndItsLines(t *testing.T) {
	root, _, _ := gestureFixture(t, "baab")
	writeFixtureFile(t, filepath.Join(root, "docs/future", score, "sketch.png"), "\x89PNG")
	snap, before := reload(t, root)
	if err := Delete(at(t, root), score, snap.Items[score].Hash, snap.Roadmap.Version, snap.Queue.Version); err != nil {
		t.Fatal(err)
	}
	var gone []string
	for path := range before {
		if filepath.Dir(filepath.Dir(path)) == "docs/future/"+score || filepath.Dir(path) == "docs/future/"+score {
			gone = append(gone, path)
		}
	}
	if len(gone) != 5 {
		t.Fatalf("expected index, design, plan, a stage and an image under the item, got %v", gone)
	}
	assertTree(t, root, before, map[string]string{roadmapRel: "", queueRel: "# Studio handoffs\n"}, gone...)
	if _, err := os.Stat(filepath.Join(root, "docs/future", score)); !os.IsNotExist(err) {
		t.Fatalf("item directory survives: %v", err)
	}
}

func TestDeleteLeavesOtherItemsLinks(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	if err := Delete(at(t, root), fullscreen, snap.Items[fullscreen].Hash, snap.Roadmap.Version, snap.Queue.Version); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before,
		map[string]string{queueRel: "- look-and-feel-pass\n- mark-unwatched-leaves-a-resume-card\n"},
		index(fullscreen))
	after, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	missing := 0
	for _, flag := range after.Project.Items[lookAndFeel].Flags {
		if flag.Kind == model.MissingLink && flag.Target == fullscreen {
			missing++
		}
	}
	if missing == 0 {
		t.Errorf("the referring item's links were not flagged: %+v", after.Project.Items[lookAndFeel].Flags)
	}
}

func TestCapture(t *testing.T) {
	root, _, before := gestureFixture(t, "screeningroom")
	temp, err := CreateDraft(at(t, root), "queue the next thing", "")
	if err != nil {
		t.Fatal(err)
	}
	fin, err := FinalizeDraft(at(t, root), temp)
	if err != nil || fin.Outcome != Finalized || fin.Slug != "queue-the-next-thing" {
		t.Fatalf("fin = %+v, err = %v", fin, err)
	}
	assertTree(t, root, before, map[string]string{
		index("queue-the-next-thing"): "---\ntitle: queue the next thing\nstate: inbox\ncreated: 2026-11-30\n---\n\n",
	})
}

func TestCaptureOutcomesKeepTheDraft(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	for _, tt := range []struct {
		title   string
		outcome FinalizeOutcome
	}{
		{"", EmptyTitle},
		{"!!!", EmptySlug},
		{"attachments", Collision},
		{"look and feel pass", Collision},
	} {
		t.Run(tt.title, func(t *testing.T) {
			before := tree(t, root)
			temp, err := CreateDraft(at(t, root), tt.title, "")
			if err != nil {
				t.Fatal(err)
			}
			fin, err := FinalizeDraft(at(t, root), temp)
			if err != nil || fin.Outcome != tt.outcome {
				t.Fatalf("fin = %+v, err = %v", fin, err)
			}
			draft, _ := filepath.Rel(root, temp)
			got := tree(t, root)
			if _, ok := got[filepath.ToSlash(draft)]; !ok {
				t.Errorf("draft was not kept")
			}
			if len(got) != len(before)+1 {
				t.Errorf("capture wrote more than its draft: %d files, was %d", len(got), len(before))
			}
		})
	}
}

// a draft swapped for a symlink while the editor is open is refused, not
// read through, and nothing lands.
func TestCaptureRefusesASymlinkedDraft(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	temp, err := CreateDraft(at(t, root), "elsewhere", "")
	if err != nil {
		t.Fatal(err)
	}
	outside := filepath.Join(t.TempDir(), "outside.md")
	writeFixtureFile(t, outside, "---\ntitle: read through a link\nstate: inbox\ncreated: 2026-11-30\n---\n")
	if err := os.Remove(temp); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, temp); err != nil {
		t.Fatal(err)
	}
	before := tree(t, root)
	fin, err := FinalizeDraft(at(t, root), temp)
	if !errors.Is(err, errSymlink) {
		t.Fatalf("fin = %+v, err = %v, want a symlink refusal", fin, err)
	}
	assertTree(t, root, before, nil)
	if _, err := os.Lstat(filepath.Join(root, "docs/future/read-through-a-link")); !os.IsNotExist(err) {
		t.Errorf("an item landed from the link's target: %v", err)
	}
	if info, err := os.Lstat(temp); err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Errorf("the draft was not left where it was: %v", err)
	}
}
