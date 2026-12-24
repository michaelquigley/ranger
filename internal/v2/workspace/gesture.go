package workspace

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/slug"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// every gesture follows v1's shape: load fresh, verify every guard it
// touches before the first write, compute the minimal bytes, then write,
// item first and order second, reporting a partial failure plainly.

// today is the date a state change writes into since.
var today = func() string { return time.Now().Format("2006-01-02") }

const capturePrefix = ".capture-"

// Refusal is a gesture that cannot mean anything against the files as they
// are. it is not a conflict: the request is what has to change.
type Refusal struct {
	Msg string
}

func (r *Refusal) Error() string { return r.Msg }

// Placement ranks an item on one side of a neighbor in its lane, guarded by
// the order file's version.
type Placement struct {
	Neighbor        string
	Side            document.Side
	ExpectedVersion string
}

func itemDir(dir, slug string) string   { return filepath.Join(dir, slug) }
func indexPath(dir, slug string) string { return filepath.Join(itemDir(dir, slug), "index.md") }

func orderPath(dir string) string { return filepath.Join(dir, orderRel) }

func (s *Snapshot) verifyItem(dir, slug, expectedHash string) (Item, error) {
	item, ok := s.Items[slug]
	if !ok {
		return Item{}, &shared.ConflictError{Path: indexPath(dir, slug), Expected: expectedHash, Actual: shared.VersionAbsent}
	}
	if item.Raw == nil {
		return Item{}, &Refusal{Msg: fmt.Sprintf("%s: %s", indexPath(dir, slug), item.Diagnostics[0])}
	}
	if item.Hash != expectedHash {
		return Item{}, &shared.ConflictError{Path: indexPath(dir, slug), Expected: expectedHash, Actual: item.Hash}
	}
	return item, nil
}

// verifyOrder refuses an unreadable order outright: its lines cannot be
// placed or removed, and the payload carries no version to guard with.
func (s *Snapshot) verifyOrder(dir, expectedVersion string) error {
	if s.Order.Err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s cannot be read: %v", orderPath(dir), s.Order.Err)}
	}
	if s.Order.Version != expectedVersion {
		return &shared.ConflictError{Path: orderPath(dir), Expected: expectedVersion, Actual: s.Order.Version}
	}
	return nil
}

// placed returns the order file with slug beside its neighbor in state's
// full lane, or nil when there is nothing to write. a move that leaves the
// lane reading as it already does writes nothing, whatever duplicate lines
// the file holds.
func (s *Snapshot) placed(dir, slug string, state model.State, place Placement) ([]byte, error) {
	if err := s.verifyOrder(dir, place.ExpectedVersion); err != nil {
		return nil, err
	}
	if place.Neighbor == slug {
		return nil, &Refusal{Msg: fmt.Sprintf("%s cannot be placed beside itself", slug)}
	}
	current := s.Project.Lane(state)
	lane := slices.DeleteFunc(slices.Clone(current), func(name string) bool { return name == slug })
	at := slices.Index(lane, place.Neighbor)
	if at < 0 {
		return nil, &Refusal{Msg: fmt.Sprintf("%s is not in %s, so %s cannot be placed beside it", place.Neighbor, state, slug)}
	}
	if place.Side == document.After {
		at++
	}
	lane = slices.Insert(lane, at, slug)
	if slices.Equal(lane, current) {
		return nil, nil
	}
	out, err := document.Place(s.Order.Raw, slug, lane, place.Neighbor, place.Side)
	if err != nil {
		return nil, &Refusal{Msg: fmt.Sprintf("%s: %v", orderPath(dir), err)}
	}
	if bytes.Equal(out, s.Order.Raw) {
		return nil, nil
	}
	return out, nil
}

// Transition sets an item's state, and since to today, in index.md alone:
// its rank stays as it was. with a placement it then ranks the item beside a
// neighbor in the lane it is moving to. setting the state the item already
// has writes nothing to index.md.
func Transition(loc future.Location, slug string, state model.State, expectedHash string, place *Placement) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	item, err := snap.verifyItem(dir, slug, expectedHash)
	if err != nil {
		return err
	}
	var newOrder []byte
	if place != nil {
		if newOrder, err = snap.placed(dir, slug, state, *place); err != nil {
			return err
		}
	}
	newItem, changed, err := document.SetState(item.Raw, state, today())
	if err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s: %v", indexPath(dir, slug), err)}
	}

	if changed {
		if err := shared.CompareAndWrite(indexPath(dir, slug), expectedHash, newItem); err != nil {
			return err
		}
	}
	if newOrder != nil {
		if err := shared.CompareAndWrite(orderPath(dir), place.ExpectedVersion, newOrder); err != nil {
			if changed {
				return fmt.Errorf("%s moved to %s, but order.yaml was not updated: %w", slug, state, err)
			}
			return err
		}
	}
	return nil
}

// Place ranks an item beside a neighbor in the lane it is already in. the
// item's hash guards the state that puts it there, and index.md is not
// written. an absent order file is created under the absent version.
func Place(loc future.Location, slug, expectedHash string, place Placement) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	item, err := snap.verifyItem(dir, slug, expectedHash)
	if err != nil {
		return err
	}
	out, err := snap.placed(dir, slug, item.Lane(), place)
	if err != nil || out == nil {
		return err
	}
	return shared.CompareAndWrite(orderPath(dir), place.ExpectedVersion, out)
}

// SaveContent lands index.md verbatim under its hash. nothing else follows
// from it: a state written here is the item's state, and the order file is
// not touched.
func SaveContent(loc future.Location, slug string, content []byte, expectedHash string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	if _, err := snap.verifyItem(dir, slug, expectedHash); err != nil {
		return err
	}
	// only the anchor rule is checked: a clean replacement repairs a refused
	// file, and other malformed content lands as it always has.
	if err := document.CheckDirect(content); err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s: %v", indexPath(dir, slug), err)}
	}
	return shared.CompareAndWrite(indexPath(dir, slug), expectedHash, content)
}

// SaveFields lands a structured save under index.md's hash: the changed
// fields and a supplied body, patched into the guarded bytes and written
// once, or not at all when nothing changes. a save the patch cannot express
// is refused whole, naming why, with the file untouched. so is one that edits
// a slot whose declaration, read with the item, is gone or has changed shape.
// the order file is not touched.
func SaveFields(loc future.Location, slug string, edits document.FieldEdits, expectedHash string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	item, err := snap.verifyItem(dir, slug, expectedHash)
	if err != nil {
		return err
	}
	out, changed, err := document.PatchFields(item.Raw, edits, snap.Vocabulary)
	if err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s: %v", indexPath(dir, slug), err)}
	}
	if !changed {
		return nil
	}
	return shared.CompareAndWrite(indexPath(dir, slug), expectedHash, out)
}

// MetadataTarget is one item of a batch: its guard and the tags and slots to
// change on it, as in FieldEdits, which can be none.
type MetadataTarget struct {
	Slug         string
	ExpectedHash string
	Tags         *[]string
	One          map[string]string
	Many         map[string][]string
}

// SaveMetadata lands structured saves on several items. every guard is
// checked and every patch prepared before the first write, those of a target
// with nothing to change included, so a batch refused there writes nothing.
// the order file is not touched.
func SaveMetadata(loc future.Location, targets []MetadataTarget) error {
	if len(targets) == 0 {
		return &Refusal{Msg: "no items were named"}
	}
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	seen := map[string]bool{}
	var patches []patch
	for _, target := range targets {
		if seen[target.Slug] {
			return &Refusal{Msg: fmt.Sprintf("%s was named twice", target.Slug)}
		}
		seen[target.Slug] = true
		item, err := snap.verifyItem(dir, target.Slug, target.ExpectedHash)
		if err != nil {
			return err
		}
		edits := document.FieldEdits{Tags: target.Tags, One: target.One, Many: target.Many}
		out, changed, err := document.PatchFields(item.Raw, edits, snap.Vocabulary)
		if err != nil {
			return &Refusal{Msg: fmt.Sprintf("%s: %v", indexPath(dir, target.Slug), err)}
		}
		if changed {
			patches = append(patches, patch{slug: target.Slug, expectedHash: target.ExpectedHash, content: out})
		}
	}
	return writePatches(dir, patches)
}

// patch is one item's prepared index.md and the hash of the bytes it was
// prepared from.
type patch struct {
	slug, expectedHash string
	content            []byte
}

// writePatches writes in order and stops at the first failure. what was
// written stays written: putting it back could undo a later hand edit, so the
// error says which items those are.
func writePatches(dir string, patches []patch) error {
	var done []string
	for _, p := range patches {
		if err := shared.CompareAndWrite(indexPath(dir, p.slug), p.expectedHash, p.content); err != nil {
			finished := "no items were updated"
			if len(done) > 0 {
				finished = "updated " + strings.Join(done, ", ")
			}
			return fmt.Errorf("%s, then stopped at %s: %w", finished, p.slug, err)
		}
		done = append(done, p.slug)
	}
	return nil
}

// SetTask checks or clears the prompt's task on one line of index.md, under
// the hash the click was made against, and changes only the byte between its
// brackets. the lane is left alone, even by the last task. setting what the
// task already says writes nothing.
func SetTask(loc future.Location, slug string, line int, checked bool, expectedHash string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	item, err := snap.verifyItem(dir, slug, expectedHash)
	if err != nil {
		return err
	}
	at := slices.IndexFunc(item.Tasks, func(task model.Task) bool { return task.Line == line })
	if at < 0 {
		return &Refusal{Msg: fmt.Sprintf("%s has no task on line %d", indexPath(dir, slug), line)}
	}
	if item.Tasks[at].Checked == checked {
		return nil
	}
	out := slices.Clone(item.Raw)
	out[item.Tasks[at].Offset] = ' '
	if checked {
		out[item.Tasks[at].Offset] = 'x'
	}
	return shared.CompareAndWrite(indexPath(dir, slug), expectedHash, out)
}

// Delete removes the item's directory, everything in it included, and every
// line the order file holds for it. the guards are index.md's hash and the
// order's version, and nothing more: other files in the directory are not
// hashed. other items' links to it are left alone, so they are flagged.
func Delete(loc future.Location, slug, expectedHash, expectedOrder string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	if _, err := snap.verifyItem(dir, slug, expectedHash); err != nil {
		return err
	}
	if err := snap.verifyOrder(dir, expectedOrder); err != nil {
		return err
	}
	newOrder, err := document.Remove(snap.Order.Raw, slug)
	if err != nil {
		return err
	}

	if _, err := lstatPath(dir, slug); err != nil {
		return err
	}
	if err := os.RemoveAll(itemDir(dir, slug)); err != nil {
		return err
	}
	if !bytes.Equal(newOrder, snap.Order.Raw) {
		if err := shared.CompareAndWrite(orderPath(dir), expectedOrder, newOrder); err != nil {
			return fmt.Errorf("%s deleted, but order.yaml was not updated: %w", slug, err)
		}
	}
	return nil
}

// FinalizeOutcome is one of capture's four ends, as in v1.
type FinalizeOutcome int

const (
	// Finalized landed the item in its own directory.
	Finalized FinalizeOutcome = iota
	// EmptyTitle cancels the capture; the draft is kept.
	EmptyTitle
	// EmptySlug means a title reduced to nothing; the draft is kept.
	EmptySlug
	// Collision means the directory already exists; the draft is kept and
	// both paths are reported.
	Collision
	// Refused means the draft's frontmatter uses a YAML anchor or alias;
	// the draft is kept and Reason says why.
	Refused
)

// Finalization reports how a capture ended. TempPath is always set, and the
// draft survives every outcome but Finalized.
type Finalization struct {
	Outcome  FinalizeOutcome
	Slug     string
	TempPath string
	DestPath string
	Reason   string
}

// CreateDraft writes a capture draft with v1's skeleton into .ranger/,
// inside the working tree and out of the items' way, and returns its path.
func CreateDraft(loc future.Location, title, body string) (string, error) {
	dir := loc.Dir
	if _, err := lstatPath(dir, rangerRel); err != nil {
		return "", err
	}
	suffix := make([]byte, 6)
	if _, err := rand.Read(suffix); err != nil {
		return "", err
	}
	path := filepath.Join(dir, rangerRel, capturePrefix+hex.EncodeToString(suffix)+".md")
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return "", err
	}
	defer f.Close()
	if _, err := f.Write(shared.NewItem(title, today(), body)); err != nil {
		return "", err
	}
	return path, nil
}

// FinalizeDraft rereads the draft, since an editor may have changed the
// title, derives the slug, claims the item's directory no-clobber, and
// links the unchanged bytes in as its index.md. a directory that already
// exists, item or not, is a collision.
func FinalizeDraft(loc future.Location, tempPath string) (*Finalization, error) {
	dir := loc.Dir
	// the editor sat between create and here, so the draft is read like
	// any other v2 file: a symlink put in its place is refused, not followed.
	relative, err := filepath.Rel(dir, tempPath)
	if err != nil || strings.HasPrefix(relative, "..") {
		return nil, fmt.Errorf("capture draft %s is outside the project", tempPath)
	}
	raw, err := readFile(dir, relative)
	if err != nil {
		return nil, fmt.Errorf("capture draft: %w", err)
	}
	item, _ := document.ParseItem(raw, "", model.Vocabulary{})
	if item.Document != nil && item.Document.Reason == model.Alias {
		return &Finalization{Outcome: Refused, TempPath: tempPath, Reason: item.Document.Message}, nil
	}
	if !item.TitleOK || item.Title == "" {
		return &Finalization{Outcome: EmptyTitle, TempPath: tempPath}, nil
	}
	name := slug.FromTitle(item.Title)
	if name == "" {
		return &Finalization{Outcome: EmptySlug, TempPath: tempPath}, nil
	}
	if _, err := lstatPath(dir, ""); err != nil {
		return nil, err
	}
	target := itemDir(dir, name)
	if err := os.Mkdir(target, 0o755); err != nil {
		if errors.Is(err, os.ErrExist) {
			return &Finalization{Outcome: Collision, TempPath: tempPath, DestPath: target}, nil
		}
		return nil, err
	}
	if err := shared.FinalizeLink(tempPath, filepath.Join(target, "index.md")); err != nil {
		_ = os.Remove(target)
		return nil, err
	}
	return &Finalization{Outcome: Finalized, Slug: name, TempPath: tempPath}, nil
}
