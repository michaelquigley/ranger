package workspace

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"

	shared "github.com/michaelquigley/ranger/internal/document"
)

func batchItem(title, fields string) string {
	return "---\ntitle: " + title + "\nstate: pending # soon\ncreated: 2026-12-02\nx-owner: michael\n" + fields + "---\n\nProse for " + title + ".\n"
}

// three picks and the neighbor nobody picked.
func batchFixture(t *testing.T) (string, *Snapshot, map[string]string) {
	t.Helper()
	root := t.TempDir()
	declareSlots(t, root)
	for path, text := range map[string]string{
		".ranger/version.yaml": "version: 2\n",
		".ranger/order.yaml":   "- c\n- a\n",
		"a/index.md":           batchItem("A", "tags: [story, spike]\nmilestone: v0.1.x\n"),
		"b/index.md":           batchItem("B", "tags: [story]\nsubsystem: [cli]\n"),
		"c/index.md":           batchItem("C", "tags: [epic, spike]\nsubsystem: [ui]\n"),
		"d/index.md":           batchItem("D", "tags: [story, spike]\n"),
	} {
		writeFixtureFile(t, filepath.Join(root, FutureRel, path), text)
	}
	snap, before := reload(t, root)
	return root, snap, before
}

func TestBatchSavesEachPickItsOwnChange(t *testing.T) {
	root, snap, before := batchFixture(t)
	hash := func(slug string) string { return snap.Items[slug].Hash }
	if err := SaveMetadata(at(t, root), []MetadataTarget{
		{Slug: "a", ExpectedHash: hash("a"), Tags: ptr([]string{"story"}), Many: map[string][]string{"subsystem": {"ui"}}},
		{Slug: "b", ExpectedHash: hash("b"), One: map[string]string{"milestone": "v0.1.x"}, Many: map[string][]string{"subsystem": {"cli", "ui"}}},
		{Slug: "c", ExpectedHash: hash("c"), Tags: ptr([]string{"epic"}), One: map[string]string{"milestone": "v0.1.x"}},
	}); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{
		index("a"): batchItem("A", "tags:\n  - story\nmilestone: v0.1.x\nsubsystem:\n  - ui\n"),
		index("b"): batchItem("B", "tags: [story]\nsubsystem:\n  - cli\n  - ui\nmilestone: v0.1.x\n"),
		index("c"): batchItem("C", "tags:\n  - epic\nsubsystem: [ui]\nmilestone: v0.1.x\n"),
	})
}

func TestBatchClearsEitherShape(t *testing.T) {
	root, snap, before := batchFixture(t)
	if err := SaveMetadata(at(t, root), []MetadataTarget{
		{Slug: "a", ExpectedHash: snap.Items["a"].Hash, Tags: ptr([]string{}), One: map[string]string{"milestone": ""}},
		{Slug: "b", ExpectedHash: snap.Items["b"].Hash, Many: map[string][]string{"subsystem": {}}},
		{Slug: "c", ExpectedHash: snap.Items["c"].Hash},
	}); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{
		index("a"): batchItem("A", ""),
		index("b"): batchItem("B", "tags: [story]\n"),
	})
}

// the last pick decides nothing until it has been checked, so an earlier one
// that could have been written is not.
func TestBatchRefusedBeforeTheFirstWrite(t *testing.T) {
	root, _, _ := batchFixture(t)
	writeFixtureFile(t, filepath.Join(root, index("wrong")), batchItem("Wrong", "subsystem: ui\n"))
	snap, before := reload(t, root)
	first := MetadataTarget{Slug: "a", ExpectedHash: snap.Items["a"].Hash, Tags: ptr([]string{"story"})}

	var conflict *shared.ConflictError
	for _, last := range []MetadataTarget{{Slug: "b", ExpectedHash: "stale"}, {Slug: "gone", ExpectedHash: "stale"}} {
		if err := SaveMetadata(at(t, root), []MetadataTarget{first, last}); !errors.As(err, &conflict) {
			t.Errorf("%s = %v, want a conflict", last.Slug, err)
		}
	}
	for name, tt := range map[string]struct {
		targets []MetadataTarget
		says    string
	}{
		"unpatchable last": {[]MetadataTarget{first, {Slug: "wrong", ExpectedHash: snap.Items["wrong"].Hash,
			Many: map[string][]string{"subsystem": {"ui"}}}}, "wrong/index.md"},
		"a repeated pick": {[]MetadataTarget{first, first}, "a was named twice"},
		"no picks":        {nil, "no items"},
	} {
		var refusal *Refusal
		if err := SaveMetadata(at(t, root), tt.targets); !errors.As(err, &refusal) || !strings.Contains(err.Error(), tt.says) {
			t.Errorf("%s = %v, want a refusal naming %q", name, err, tt.says)
		}
	}
	assertTree(t, root, before, nil)
}

// a file changed after the checks stops the batch there. the writes before it
// stand, the ones after it are not made, and the error says so.
func TestBatchSaysWhereAWriteStopped(t *testing.T) {
	root, snap, before := batchFixture(t)
	dir := at(t, root).Dir
	good := func(slug string) patch { return patch{slug, snap.Items[slug].Hash, []byte("new " + slug)} }
	var conflict *shared.ConflictError

	err := writePatches(dir, []patch{{"a", "stale", nil}, good("b")})
	if !errors.As(err, &conflict) || !strings.HasPrefix(err.Error(), "no items were updated, then stopped at a: ") {
		t.Errorf("first write = %v", err)
	}
	assertTree(t, root, before, nil)

	err = writePatches(dir, []patch{good("a"), good("b"), {"c", "stale", nil}, good("d")})
	if !errors.As(err, &conflict) || !strings.HasPrefix(err.Error(), "updated a, b, then stopped at c: ") {
		t.Errorf("third write = %v", err)
	}
	assertTree(t, root, before, map[string]string{index("a"): "new a", index("b"): "new b"})
}
