package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

const anchored = "---\ntitle: anchored\nstate: inbox\ncreated: 2026-12-02\nx-pool: &pool [spike]\ntags: *pool\n---\n\nprose\n"

// an anchored item stays available by its directory name with its bytes
// and hash; a raw save that keeps an alias is refused with the file intact,
// and a clean replacement repairs it.
func TestAnchoredItemRepairsThroughRawSave(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	writeFixtureFile(t, filepath.Join(root, index("anchored")), anchored)
	snap, before := reload(t, root)
	item := snap.Items["anchored"]
	if item.Raw == nil || item.Hash != shared.Hash([]byte(anchored)) || item.Document == nil ||
		item.Document.Reason != model.Alias || !strings.HasPrefix(item.Document.Message, "index.md: ") {
		t.Fatalf("anchored item = %+v", item)
	}
	if flags := snap.Project.Items["anchored"].Flags; len(flags) != 1 || flags[0].Kind != model.Malformed {
		t.Errorf("flags = %+v", flags)
	}

	// the state change interprets the file, so it refuses too.
	var refusal *Refusal
	if err := Transition(at(t, root), "anchored", model.Horizon, item.Hash, nil); !errors.As(err, &refusal) || !strings.Contains(err.Error(), "&pool") {
		t.Errorf("state change = %v", err)
	}
	stillAliased := strings.Replace(anchored, "x-pool: &pool [spike]\ntags: *pool", "tags: *missing", 1)
	err := SaveContent(at(t, root), "anchored", []byte(stillAliased), item.Hash)
	if !errors.As(err, &refusal) || !strings.Contains(err.Error(), "*missing") || !strings.Contains(err.Error(), "index.md") {
		t.Fatalf("raw save keeping an alias = %v", err)
	}
	assertTree(t, root, before, nil)

	repaired := strings.Replace(stillAliased, "tags: *missing", "tags: [spike]", 1)
	if err := SaveContent(at(t, root), "anchored", []byte(repaired), item.Hash); err != nil {
		t.Fatal(err)
	}
	assertTree(t, root, before, map[string]string{index("anchored"): repaired})
	if snap, _ = reload(t, root); snap.Items["anchored"].Document != nil {
		t.Errorf("repaired item still refused: %+v", snap.Items["anchored"].Document)
	}

	// unrelated malformed content still lands, as it always has.
	broken := "---\ntitle: [unterminated\n---\n"
	if err := SaveContent(at(t, root), "anchored", []byte(broken), shared.Hash([]byte(repaired))); err != nil {
		t.Errorf("malformed raw save = %v", err)
	}
}

func TestCaptureRefusesAnAnchoredDraft(t *testing.T) {
	root, _, before := gestureFixture(t, "screeningroom")
	temp, err := CreateDraft(at(t, root), "anchored", "")
	if err != nil {
		t.Fatal(err)
	}
	writeFixtureFile(t, temp, anchored)
	fin, err := FinalizeDraft(at(t, root), temp)
	if err != nil || fin.Outcome != Refused || fin.TempPath != temp || !strings.Contains(fin.Reason, "&pool") {
		t.Fatalf("fin = %+v, err = %v", fin, err)
	}
	draft, _ := filepath.Rel(root, temp)
	assertTree(t, root, before, map[string]string{filepath.ToSlash(draft): anchored})
}

// the rule holds in the version marker, which fails the project, and in a
// view, which fails only that view.
func TestAnchorsInConventionFiles(t *testing.T) {
	root := copyFixture(t, "screeningroom")
	writeFixtureFile(t, filepath.Join(root, FutureRel, rangerRel, "queue.yaml"), "- &first look-and-feel-pass\n- fullscreen-in-the-client\n")
	snapshot, err := Load(at(t, root))
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.Queue.Err == nil || !strings.Contains(snapshot.Queue.Err.Error(), "queue.yaml") ||
		!strings.Contains(snapshot.Queue.Err.Error(), "&first") || snapshot.Roadmap.Err != nil || len(snapshot.Items) != 3 {
		t.Errorf("queue = %+v, roadmap = %+v", snapshot.Queue, snapshot.Roadmap)
	}

	writeFixtureFile(t, filepath.Join(root, FutureRel, versionRel), "x: &v 2\nversion: *v\n")
	if _, err := Detect(at(t, root)); err == nil || !strings.Contains(err.Error(), "version.yaml") || !strings.Contains(err.Error(), "&v") {
		t.Errorf("detect = %v", err)
	}
	// an anchor cannot hide in a second document after the marker.
	writeFixtureFile(t, filepath.Join(root, FutureRel, versionRel), "version: 2\n---\nx: &a b\n")
	if _, err := Detect(at(t, root)); err == nil || !strings.Contains(err.Error(), "version.yaml") || !strings.Contains(err.Error(), "line 2: a second YAML document") {
		t.Errorf("detect with a second document = %v", err)
	}
	for _, marker := range []string{"---\nversion: 2\n...\n# hand-written\n", "version: 2\n---\n", "version: 2\n---\n# a note\n"} {
		writeFixtureFile(t, filepath.Join(root, FutureRel, versionRel), marker)
		if version, err := Detect(at(t, root)); err != nil || version != V2 {
			t.Errorf("detect %q = %v, %v", marker, version, err)
		}
	}
}

func TestVocabularyIsOptionalAndLocal(t *testing.T) {
	root := copyFixture(t, "screeningroom")
	if vocabulary, err := LoadVocabulary(at(t, root)); err != nil || vocabulary.Tags.Declared {
		t.Fatalf("absent file = %+v, %v", vocabulary, err)
	}
	outside := filepath.Join(t.TempDir(), "metadata.yaml")
	writeFixtureFile(t, outside, "tags: [spike]\n")
	if err := os.Symlink(outside, filepath.Join(root, FutureRel, metadataRel)); err != nil {
		t.Fatal(err)
	}
	if vocabulary, err := LoadVocabulary(at(t, root)); !errors.Is(err, errSymlink) || vocabulary.Tags.Declared {
		t.Errorf("symlinked file = %+v, %v", vocabulary, err)
	}
	if _, err := Load(at(t, root)); err != nil {
		t.Errorf("a broken vocabulary failed the project: %v", err)
	}
}

// the reproducer from terminus 35210e521db0: a state change on a multiline
// flow mapping is refused, and index.md stays byte for byte as it was.
func TestStateChangeRefusesAMultilineFlowMapping(t *testing.T) {
	root, _, _ := gestureFixture(t, "screeningroom")
	const multiline = "---\n{\n  title: A,\n  state: inbox,\n  created: 2026-12-02,\n  since: 2026-12-01\n}\n---\nbody\n"
	writeFixtureFile(t, filepath.Join(root, index("flow")), multiline)
	snap, before := reload(t, root)
	var refusal *Refusal
	err := Transition(at(t, root), "flow", model.Horizon, snap.Items["flow"].Hash, nil)
	if !errors.As(err, &refusal) || !strings.Contains(err.Error(), "edit the file by hand") {
		t.Fatalf("err = %v, want a refusal", err)
	}
	assertTree(t, root, before, nil)
	if raw, _ := os.ReadFile(filepath.Join(root, index("flow"))); string(raw) != multiline {
		t.Errorf("index.md changed:\n%s", raw)
	}
}
