package workspace

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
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

const orderFile = "docs/future/.ranger/order.yaml"

func TestStateChangeWritesOneFile(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	if err := Transition(at(t, root), unwatched, model.Horizon, snap.Items[unwatched].Hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index(unwatched): `---
title: mark unwatched leaves a resume card
tags: [defect]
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

func TestMoveBackToInboxKeepsTheRank(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	if err := Transition(at(t, root), fullscreen, model.Inbox, snap.Items[fullscreen].Hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index(fullscreen): `---
title: fullscreen in the client
tags: [story]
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

func reload(t *testing.T, root string) (*Snapshot, map[string]string) {
	t.Helper()
	snap, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	return snap, tree(t, root)
}

// collection writes the design's items, alpha to delta captured a day
// apart, with the states given and pending for the rest, and an order file
// unless order is empty.
func collection(t *testing.T, order string, states map[string]model.State) (string, *Snapshot, map[string]string) {
	t.Helper()
	fixedToday(t, "2026-12-22")
	root := t.TempDir()
	writeFixtureFile(t, filepath.Join(root, FutureRel, versionRel), "version: 2\n")
	for i, slug := range []string{"alpha", "bravo", "charlie", "delta"} {
		state := states[slug]
		if state == "" {
			state = model.Pending
		}
		writeFixtureFile(t, filepath.Join(root, index(slug)), collected(slug, state, i))
	}
	if order != "" {
		writeFixtureFile(t, filepath.Join(root, orderFile), order)
	}
	snap, before := reload(t, root)
	return root, snap, before
}

func collected(slug string, state model.State, i int) string {
	return fmt.Sprintf("---\ntitle: %s\nstate: %s\nsince: 2026-12-10\ncreated: 2026-12-0%d\n---\n", slug, state, i+1)
}

// moved is an item's file after a state change on 2026-12-22.
func moved(slug string, state model.State, i int) string {
	return strings.Replace(collected(slug, state, i), "since: 2026-12-10", "since: 2026-12-22", 1)
}

func assertLane(t *testing.T, root string, state model.State, want ...string) {
	t.Helper()
	snap, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	for _, lanes := range [][]model.Lane{snap.Project.Roadmap, snap.Project.Queue} {
		if got := laneItems(lanes, state); !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", state, got, want)
		}
	}
}

// each placement within Pending writes the order file alone, exactly as
// given, and both views read back in the promised order.
func TestPlaceWithinALane(t *testing.T) {
	const ranks = "- alpha\n- bravo\n- charlie\n- delta\n"
	for _, tt := range []struct {
		name     string
		order    string
		states   map[string]model.State
		slug     string
		neighbor string
		side     document.Side
		want     string
		lane     []string
	}{
		{"before the item below a gap", ranks, nil, "delta", "charlie", document.Before,
			"- alpha\n- bravo\n- delta\n- charlie\n", []string{"alpha", "bravo", "delta", "charlie"}},
		{"after the item above a gap", ranks, nil, "delta", "alpha", document.After,
			"- alpha\n- delta\n- bravo\n- charlie\n", []string{"alpha", "delta", "bravo", "charlie"}},
		{"the first drag, before charlie", "", nil, "delta", "charlie", document.Before,
			"- alpha\n- bravo\n- delta\n", []string{"alpha", "bravo", "delta", "charlie"}},
		{"the first drag, after alpha", "", nil, "delta", "alpha", document.After,
			"- alpha\n- delta\n", []string{"alpha", "delta", "bravo", "charlie"}},
		{"a ranked item into the unranked part, past another lane's ranks",
			"# ranked\n- alpha # keep\n- bravo\n", map[string]model.State{"bravo": model.Horizon}, "alpha", "charlie", document.After,
			"# ranked\n- bravo\n- charlie\n- alpha # keep\n", []string{"charlie", "alpha", "delta"}},
		{"one line of a lane interleaved with another's",
			"- alpha\n- bravo # horizon\n- charlie\n\n# later\n- delta\n", map[string]model.State{"bravo": model.Horizon}, "delta", "alpha", document.After,
			"- alpha\n- delta\n- bravo # horizon\n- charlie\n\n# later\n", []string{"alpha", "delta", "charlie"}},
		{"a duplicated line", "- alpha\n- delta\n- bravo\n- delta\n- charlie\n", nil, "delta", "charlie", document.After,
			ranks, []string{"alpha", "bravo", "charlie", "delta"}},
		{"another item's duplicates stay", "- alpha\n- delta\n- bravo\n- bravo # twice\n- charlie\n", nil, "delta", "charlie", document.After,
			"- alpha\n- bravo\n- bravo # twice\n- charlie\n- delta\n", []string{"alpha", "bravo", "charlie", "delta"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			root, snap, before := collection(t, tt.order, tt.states)
			place := Placement{Neighbor: tt.neighbor, Side: tt.side, ExpectedVersion: snap.Order.Version}
			if err := Place(at(t, root), tt.slug, snap.Items[tt.slug].Hash, place); err != nil {
				t.Fatal(err)
			}
			assertTree(t, root, before, map[string]string{orderFile: tt.want})
			assertLane(t, root, model.Pending, tt.lane...)
		})
	}
}

// building and evaluating take a rank like any lane, whatever waits on the
// operator.
func TestPlaceInADatedLane(t *testing.T) {
	building := map[string]model.State{"alpha": model.Building, "bravo": model.Building, "charlie": model.Building}
	root, _, _ := collection(t, "", building)
	writeFixtureFile(t, filepath.Join(root, "docs/future/charlie/plan.md"), "---\nstages: [one]\n---\n")
	writeFixtureFile(t, filepath.Join(root, "docs/future/charlie/stages/one.md"), "---\nstatus: built\n---\n")
	snap, before := reload(t, root)
	assertLane(t, root, model.Building, "alpha", "bravo", "charlie")
	place := Placement{Neighbor: "alpha", Side: document.Before, ExpectedVersion: shared.VersionAbsent}
	if err := Place(at(t, root), "bravo", snap.Items["bravo"].Hash, place); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{orderFile: "- bravo\n"})
	assertLane(t, root, model.Building, "bravo", "alpha", "charlie")
}

// a drop that leaves the lane as it reads writes nothing: no file is
// created, a bracketed list keeps its form, and duplicates stay.
func TestPlaceWhereItAlreadyIsWritesNothing(t *testing.T) {
	for _, tt := range []struct {
		order, slug, neighbor string
		side                  document.Side
	}{
		{"", "bravo", "alpha", document.After},
		{"", "bravo", "charlie", document.Before},
		{"[alpha, bravo, charlie]\n", "bravo", "charlie", document.Before},
		{"- alpha\n- bravo\n- alpha\n- bravo\n", "bravo", "alpha", document.After},
	} {
		root, snap, before := collection(t, tt.order, nil)
		place := Placement{Neighbor: tt.neighbor, Side: tt.side, ExpectedVersion: snap.Order.Version}
		if err := Place(at(t, root), tt.slug, snap.Items[tt.slug].Hash, place); err != nil {
			t.Fatal(err)
		}
		if err := Transition(at(t, root), tt.slug, model.Pending, snap.Items[tt.slug].Hash, &place); err != nil {
			t.Fatal(err)
		}
		assertTree(t, root, before, nil)
	}
}

// a state change alone never touches the order, so a rank shows again when
// the item returns.
func TestStateAloneKeepsTheRank(t *testing.T) {
	const ranks = "- alpha\n- bravo\n- charlie\n- delta\n"
	horizon := map[string]model.State{"alpha": model.Horizon, "charlie": model.Horizon}
	root, snap, before := collection(t, ranks, horizon)
	if err := Transition(at(t, root), "alpha", model.Pending, snap.Items["alpha"].Hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index("alpha"): moved("alpha", model.Pending, 0)})
	assertLane(t, root, model.Pending, "alpha", "bravo", "delta")
	snap, _ = reload(t, root)
	if err := Transition(at(t, root), "alpha", model.Horizon, snap.Items["alpha"].Hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index("alpha"): moved("alpha", model.Horizon, 0)})
	assertLane(t, root, model.Horizon, "alpha", "charlie")
}

func TestStateWithAPlacement(t *testing.T) {
	inbox := map[string]model.State{"delta": model.Inbox, "charlie": model.Horizon}
	for _, tt := range []struct {
		name, order, neighbor string
		state                 model.State
		side                  document.Side
		want                  string
		lane                  []string
	}{
		{"an unranked capture beside a ranked item", "- charlie\n- alpha\n", "alpha", model.Pending, document.Before,
			"- charlie\n- delta\n- alpha\n", []string{"delta", "alpha", "bravo"}},
		{"a ranked capture beside an unranked item", "- delta # mine\n- charlie\n", "alpha", model.Pending, document.After,
			"- charlie\n- alpha\n- delta # mine\n", []string{"alpha", "delta", "bravo"}},
		{"with no order file", "", "charlie", model.Horizon, document.Before, "- delta\n", []string{"delta", "charlie"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			root, snap, before := collection(t, tt.order, inbox)
			place := &Placement{Neighbor: tt.neighbor, Side: tt.side, ExpectedVersion: snap.Order.Version}
			if err := Transition(at(t, root), "delta", tt.state, snap.Items["delta"].Hash, place); err != nil {
				t.Fatal(err)
			}
			assertTree(t, root, before, map[string]string{index("delta"): moved("delta", tt.state, 3), orderFile: tt.want})
			assertLane(t, root, tt.state, tt.lane...)
		})
	}
}

func TestStaleGuardsRefuseWithNothingWritten(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	hash, version := snap.Items[fullscreen].Hash, snap.Order.Version
	stale := Placement{Neighbor: unwatched, Side: document.After, ExpectedVersion: "stale"}
	fresh := Placement{Neighbor: unwatched, Side: document.After, ExpectedVersion: version}
	absent := Placement{Neighbor: unwatched, Side: document.After, ExpectedVersion: shared.VersionAbsent}
	across := Placement{Neighbor: lookAndFeel, Side: document.After, ExpectedVersion: "stale"}
	for name, gesture := range map[string]func() error{
		"state, stale hash":             func() error { return Transition(at(t, root), fullscreen, model.Horizon, "stale", nil) },
		"state, stale order":            func() error { return Transition(at(t, root), fullscreen, model.Building, hash, &across) },
		"place, stale order":            func() error { return Place(at(t, root), fullscreen, hash, stale) },
		"place, stale hash":             func() error { return Place(at(t, root), fullscreen, "stale", fresh) },
		"save, stale hash":              func() error { return SaveContent(at(t, root), fullscreen, []byte("x"), "stale") },
		"delete, stale hash":            func() error { return Delete(at(t, root), fullscreen, "stale", version) },
		"delete, stale order":           func() error { return Delete(at(t, root), fullscreen, hash, "stale") },
		"absent expected, file present": func() error { return Place(at(t, root), fullscreen, hash, absent) },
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
	root, snap, _ := gestureFixture(t, "screeningroom")
	writeFixtureFile(t, filepath.Join(root, index("flow")), "---\n{title: flow, state: inbox, created: 2026-11-01}\n---\n")
	hash, version := snap.Items[fullscreen].Hash, snap.Order.Version
	beside := func(neighbor string) Placement {
		return Placement{Neighbor: neighbor, Side: document.Before, ExpectedVersion: version}
	}
	// another hand moved the neighbor to a different lane after the drag's
	// view was painted.
	before := snap.Items[unwatched]
	if err := Transition(at(t, root), unwatched, model.Horizon, before.Hash, nil); err != nil {
		t.Fatal(err)
	}
	snap, files := reload(t, root)
	for name, gesture := range map[string]func() error{
		"flow mapping": func() error {
			place := beside(unwatched)
			return Transition(at(t, root), "flow", model.Horizon, snap.Items["flow"].Hash, &place)
		},
		"the neighbor left the lane": func() error { return Place(at(t, root), fullscreen, hash, beside(unwatched)) },
		"the neighbor is not in the destination": func() error {
			place := beside(lookAndFeel)
			return Transition(at(t, root), fullscreen, model.Horizon, hash, &place)
		},
		"no such neighbor": func() error { return Place(at(t, root), fullscreen, hash, beside("nowhere")) },
		"beside itself":    func() error { return Place(at(t, root), fullscreen, hash, beside(fullscreen)) },
	} {
		t.Run(name, func(t *testing.T) {
			var refusal *Refusal
			if err := gesture(); !errors.As(err, &refusal) {
				t.Fatalf("err = %v, want a refusal", err)
			}
			assertTree(t, root, files, nil)
		})
	}
}

// an unreadable order refuses what would write it and nothing else.
func TestAnUnreadableOrderRefusesOnlyWhatNeedsIt(t *testing.T) {
	root, snap, before := collection(t, "- [broken\n", nil)
	hash := snap.Items["delta"].Hash
	place := Placement{Neighbor: "alpha", Side: document.Before, ExpectedVersion: snap.Order.Version}
	for name, gesture := range map[string]func() error{
		"place":           func() error { return Place(at(t, root), "delta", hash, place) },
		"state and place": func() error { return Transition(at(t, root), "delta", model.Pending, hash, &place) },
		"delete":          func() error { return Delete(at(t, root), "delta", hash, snap.Order.Version) },
	} {
		var refusal *Refusal
		if err := gesture(); !errors.As(err, &refusal) || !strings.Contains(err.Error(), "order.yaml") {
			t.Errorf("%s = %v, want a refusal naming order.yaml", name, err)
		}
		assertTree(t, root, before, nil)
	}
	if err := Transition(at(t, root), "delta", model.Horizon, hash, nil); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index("delta"): moved("delta", model.Horizon, 3)})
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
	if err := Delete(at(t, root), score, snap.Items[score].Hash, snap.Order.Version); err != nil {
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
	assertTree(t, root, before, map[string]string{orderFile: "# Studio handoffs\n"}, gone...)
	if _, err := os.Stat(filepath.Join(root, "docs/future", score)); !os.IsNotExist(err) {
		t.Fatalf("item directory survives: %v", err)
	}
}

func TestDeleteTakesEveryLineOfTheItem(t *testing.T) {
	root, snap, before := collection(t, "- delta\n- alpha\n# note\n- delta # again\n", nil)
	if err := Delete(at(t, root), "delta", snap.Items["delta"].Hash, snap.Order.Version); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{orderFile: "- alpha\n# note\n"}, index("delta"))
}

func TestDeleteLeavesOtherItemsLinks(t *testing.T) {
	root, snap, before := gestureFixture(t, "screeningroom")
	if err := Delete(at(t, root), fullscreen, snap.Items[fullscreen].Hash, snap.Order.Version); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before,
		map[string]string{orderFile: "- look-and-feel-pass\n- mark-unwatched-leaves-a-resume-card\n"},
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

// a click changes the one byte of the box it is on: of two tasks worded the
// same, and of one nested, in a CRLF file that also shows boxes as code.
func TestSetTask(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	file := strings.ReplaceAll("---\ntitle: mark unwatched leaves a resume card\nstate: evaluating\ncreated: 2026-10-15 # é\n---\n\n"+
		"    - [ ] an example\n\n- [ ] same\n\nprose\n\n- [ ] same\n    - [ ] nested\n\n```\n- [ ] fenced\n```\n\n## Notes\n\n- [ ] later\n", "\n", "\r\n")
	path := filepath.Join(root, index(unwatched))
	writeFixtureFile(t, path, file)
	snap, before := reload(t, root)
	item := snap.Items[unwatched]
	if count := item.Checklist(); count != (model.Checklist{Open: 3, Total: 3}) {
		t.Fatalf("checklist = %+v", count)
	}
	set := func(line int, checked bool, hash string) error {
		return SetTask(at(t, root), unwatched, line, checked, hash)
	}

	steps := []struct {
		task     int
		checked  bool
		old, new string
		open     int
	}{
		{1, true, "prose\r\n\r\n- [ ] same", "prose\r\n\r\n- [x] same", 2},
		{2, true, "    - [ ] nested", "    - [x] nested", 1},
		{1, false, "prose\r\n\r\n- [x] same", "prose\r\n\r\n- [ ] same", 2},
		{1, true, "prose\r\n\r\n- [ ] same", "prose\r\n\r\n- [x] same", 1},
		{0, true, "example\r\n\r\n- [ ] same", "example\r\n\r\n- [x] same", 0},
	}
	for _, step := range steps {
		if err := set(item.Tasks[step.task].Line, step.checked, snap.Items[unwatched].Hash); err != nil {
			t.Fatal(err)
		}
		file = strings.Replace(file, step.old, step.new, 1)
		assertTree(t, root, before, map[string]string{index(unwatched): file})
		snap, _ = reload(t, root)
		if got := snap.Items[unwatched]; got.Checklist().Open != step.open || got.Lane() != model.Evaluating {
			t.Errorf("after %+v: %+v in %s", step, got.Checklist(), got.Lane())
		}
	}

	hash := snap.Items[unwatched].Hash
	if err := set(item.Tasks[0].Line, true, hash); err != nil {
		t.Errorf("setting it to what it says = %v", err)
	}
	var refused *Refusal
	for _, line := range []int{0, 7, 17, 22, 99} {
		if err := set(line, true, hash); !errors.As(err, &refused) {
			t.Errorf("line %d = %v", line, err)
		}
	}
	// a line put in above since the click moves nothing under it.
	inserted := strings.Replace(file, "    - [ ] an example", "new\r\n\r\n    - [ ] an example", 1)
	writeFixtureFile(t, path, inserted)
	var stale *shared.ConflictError
	if err := set(item.Tasks[0].Line, false, hash); !errors.As(err, &stale) {
		t.Errorf("a stale click = %v", err)
	}
	assertTree(t, root, before, map[string]string{index(unwatched): inserted})
}
