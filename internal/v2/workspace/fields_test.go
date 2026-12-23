package workspace

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/document"
)

func ptr[T any](v T) *T { return &v }

func declareSlots(t *testing.T, root string) {
	t.Helper()
	writeFixtureFile(t, filepath.Join(root, FutureRel, metadataRel), "slots:\n  subsystem:\n    many: [cli, ui]\n  milestone:\n    one: [v0.1.x]\n")
}

// a hand-authored item with a design, a plan, a stage, a sidecar and lines
// in both views: a milestone-only save changes one line of index.md and
// nothing else in the tree.
const handItem = `---
title: agent MCP score creation from a local file
state: building   # since the audition
since: 2026-11-16
created: 2026-11-15
tags:
  - spike   # first look
  # docs came later
  - docs
x-owner: michael
source: ../baabhive/sessions/2026-11-15-velvet-brick-spine/README.md
milestone: v0.1.x
---

Let an agent create or replace a complete score from a local file. See the [design](design.md).

- [ ] audition the create call

## why

Undo and redo stay available for the audition.

## background

The [plan](plan.md) has the stages.
`

func TestMilestoneSaveChangesOneLineInTheTree(t *testing.T) {
	root, _, _ := gestureFixture(t, "baab")
	declareSlots(t, root)
	writeFixtureFile(t, filepath.Join(root, index(score)), handItem)
	writeFixtureFile(t, filepath.Join(root, "docs/future", score, "sketch.png"), "\x89PNG")
	snap, before := reload(t, root)

	err := SaveFields(at(t, root), score, document.FieldEdits{One: map[string]string{"milestone": "v0.2.x"}}, snap.Items[score].Hash)
	if err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{
		index(score): strings.Replace(handItem, "milestone: v0.1.x\n", "milestone: v0.2.x\n", 1),
	})
	after, _ := reload(t, root)
	if item := after.Items[score]; item.Slots["milestone"][0] != "v0.2.x" || len(item.Diagnostics) != 0 || len(after.Project.Items[score].Flags) != 0 {
		t.Errorf("read back %+v, flags %+v", item.Item, after.Project.Items[score].Flags)
	}
}

// a title edit keeps the directory name, and a value no suggestion list
// holds saves as typed.
func TestTitleAndUnlistedValuesSaveInPlace(t *testing.T) {
	root, _, _ := gestureFixture(t, "baab")
	declareSlots(t, root)
	snap, before := reload(t, root)
	raw := before[index(score)]
	err := SaveFields(at(t, root), score, document.FieldEdits{
		Title: ptr("Scores from local files"), Many: map[string][]string{"subsystem": {"cli", "daemon"}}, One: map[string]string{"milestone": "v9"},
	}, snap.Items[score].Hash)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Replace(raw, "title: agent MCP score creation from a local file", "title: Scores from local files", 1)
	want = strings.Replace(want, "source: ../baabhive/sessions/2026-11-15-velvet-brick-spine/README.md\n",
		"source: ../baabhive/sessions/2026-11-15-velvet-brick-spine/README.md\nsubsystem:\n  - cli\n  - daemon\nmilestone: v9\n", 1)
	assertTree(t, root, before, map[string]string{index(score): want})
}

func TestFieldSaveGuardsWriteNothing(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	declareSlots(t, root)
	writeFixtureFile(t, filepath.Join(root, index("flow")), "---\n{\n  title: A,\n  state: inbox,\n  milestone: v1,\n  created: 2026-12-02\n}\n---\nbody\n")
	writeFixtureFile(t, filepath.Join(root, index("unfenced")), "---\ntitle: A\nbody with no closing fence\n")
	writeFixtureFile(t, filepath.Join(root, index("invalid")), "---\ntitle: [unterminated\n---\nbody\n")
	writeFixtureFile(t, filepath.Join(root, index("sequence")), "---\n- a\n- b\n---\nbody\n")
	writeFixtureFile(t, filepath.Join(root, index("task")), "---\ntitle: A\nstate: inbox\ncreated: 2026-12-02\nsubsystem: ui\n---\nbody\n")
	snap, before := reload(t, root)
	hash := func(slug string) string { return snap.Items[slug].Hash }
	body := document.FieldEdits{Body: ptr("new body\n")}

	var conflict *shared.ConflictError
	if err := SaveFields(at(t, root), fullscreen, document.FieldEdits{One: map[string]string{"milestone": "v2"}}, "stale"); !errors.As(err, &conflict) {
		t.Errorf("stale hash = %v, want a conflict", err)
	}
	for name, save := range map[string]func() error{
		"flow mapping key": func() error {
			return SaveFields(at(t, root), "flow", document.FieldEdits{One: map[string]string{"milestone": "v2"}, Body: ptr("new\n")}, hash("flow"))
		},
		"broken fence, body only":  func() error { return SaveFields(at(t, root), "unfenced", body, hash("unfenced")) },
		"invalid yaml, body only":  func() error { return SaveFields(at(t, root), "invalid", body, hash("invalid")) },
		"sequence root, body only": func() error { return SaveFields(at(t, root), "sequence", body, hash("sequence")) },
		"clearing a malformed subsystem": func() error {
			return SaveFields(at(t, root), "task", document.FieldEdits{Title: ptr("B"), Many: map[string][]string{"subsystem": {}}}, hash("task"))
		},
	} {
		t.Run(name, func(t *testing.T) {
			var refusal *Refusal
			err := save()
			if !errors.As(err, &refusal) || !strings.Contains(err.Error(), "edit the raw Markdown") || !strings.Contains(err.Error(), "index.md") {
				t.Fatalf("err = %v, want a refusal pointing to raw editing", err)
			}
			assertTree(t, root, before, nil)
		})
	}
	if err := SaveFields(at(t, root), fullscreen, document.FieldEdits{Tags: ptr([]string{"story"}), Many: map[string][]string{"subsystem": {}}}, hash(fullscreen)); err != nil {
		t.Errorf("no-op = %v", err)
	}
	assertTree(t, root, before, nil)
}

// the declaration can change while a form is open. the item has not, so its
// hash says nothing about it: the save is judged by the vocabulary read with
// it, a clear included, and is refused whole.
func TestFieldSaveFollowsTheDeclarationThereIsNow(t *testing.T) {
	root, _, _ := gestureFixture(t, "baab")
	declareSlots(t, root)
	writeFixtureFile(t, filepath.Join(root, index(score)), handItem)
	snap, _ := reload(t, root)
	save := func(edits document.FieldEdits) error {
		return SaveFields(at(t, root), score, edits, snap.Items[score].Hash)
	}
	metadata := filepath.Join(root, FutureRel, metadataRel)
	clearing := document.FieldEdits{Title: ptr("B"), One: map[string]string{"milestone": ""}}
	for name, declared := range map[string]string{
		"removed":       "slots:\n  subsystem:\n    many: [cli, ui]\n",
		"changed shape": "slots:\n  milestone:\n    many: [v0.1.x]\n",
		"unreadable":    "slots: [\n",
	} {
		writeFixtureFile(t, metadata, declared)
		_, before := reload(t, root)
		var refusal *Refusal
		if err := save(clearing); !errors.As(err, &refusal) || !strings.Contains(err.Error(), "milestone") {
			t.Errorf("%s: err = %v, want a refusal", name, err)
		}
		assertTree(t, root, before, nil)
	}
	// other suggestions leave the edit as valid as it was.
	writeFixtureFile(t, metadata, "slots:\n  milestone:\n    one: []\n")
	_, before := reload(t, root)
	if err := save(clearing); err != nil {
		t.Fatal(err)
	}
	want := strings.Replace(handItem, "milestone: v0.1.x\n", "", 1)
	want = strings.Replace(want, "title: agent MCP score creation from a local file", "title: B", 1)
	assertTree(t, root, before, map[string]string{index(score): want})
}
