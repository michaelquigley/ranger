package workspace

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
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
// item first and view second, reporting a partial failure plainly.

// today is the date a state change writes into since.
var today = func() string { return time.Now().Format("2006-01-02") }

const capturePrefix = ".capture-"

// Refusal is a gesture that cannot mean anything against the files as they
// are. it is not a conflict: the request is what has to change.
type Refusal struct {
	Msg string
}

func (r *Refusal) Error() string { return r.Msg }

// Placement puts an item's line in one view at an anchor, guarded by that
// view file's version.
type Placement struct {
	View            model.ViewName
	Anchor          document.Anchor
	ExpectedVersion string
}

func itemDir(dir, slug string) string   { return filepath.Join(dir, slug) }
func indexPath(dir, slug string) string { return filepath.Join(itemDir(dir, slug), "index.md") }

func viewPath(dir string, name model.ViewName) string {
	return filepath.Join(dir, rangerRel, string(name)+".yaml")
}

func (s *Snapshot) view(name model.ViewName) ViewFile {
	if name == model.Queue {
		return s.Queue
	}
	return s.Roadmap
}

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

// verifyView refuses an unreadable view outright: its lines cannot be
// placed or removed, and the payload carries no version to guard with.
func (s *Snapshot) verifyView(dir string, name model.ViewName, expectedVersion string) (ViewFile, error) {
	view := s.view(name)
	if view.Err != nil {
		return ViewFile{}, &Refusal{Msg: fmt.Sprintf("%s cannot be read: %v", viewPath(dir, name), view.Err)}
	}
	if view.Version != expectedVersion {
		return ViewFile{}, &shared.ConflictError{Path: viewPath(dir, name), Expected: expectedVersion, Actual: view.Version}
	}
	return view, nil
}

// Transition sets an item's state, and since to today, in index.md alone.
// with a placement it then puts the item's line in that view: at the
// anchor, moving a line the view already holds, except in Building and
// Evaluating, which take no position, where a held line stays and a new
// one goes to the end. a move into the Inbox never places, because the
// Inbox ignores the view files. setting the state the item already has
// writes nothing to index.md.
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
	var view ViewFile
	if place != nil {
		if view, err = snap.verifyView(dir, place.View, place.ExpectedVersion); err != nil {
			return err
		}
	}

	newItem, changed, err := document.SetState(item.Raw, state, today())
	if err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s: %v", indexPath(dir, slug), err)}
	}
	var newView []byte
	if place != nil && state != model.Inbox {
		anchor := place.Anchor
		if state == model.Building || state == model.Evaluating {
			anchor = document.Anchor{}
			held, err := document.Contains(view.Raw, slug)
			if err != nil {
				return err
			}
			if held {
				place = nil
			}
		}
		if place != nil {
			if newView, err = document.Place(view.Raw, slug, anchor); err != nil {
				return &Refusal{Msg: fmt.Sprintf("%s: %v", viewPath(dir, place.View), err)}
			}
			if bytes.Equal(newView, view.Raw) {
				newView = nil
			}
		}
	}

	if changed {
		if err := shared.CompareAndWrite(indexPath(dir, slug), expectedHash, newItem); err != nil {
			return err
		}
	}
	if newView != nil {
		if err := shared.CompareAndWrite(viewPath(dir, place.View), place.ExpectedVersion, newView); err != nil {
			if changed {
				return fmt.Errorf("%s moved to %s, but %s.yaml was not updated: %w", slug, state, place.View, err)
			}
			return err
		}
	}
	return nil
}

// Place puts an item's line in a view at the anchor, moving a line the view
// already holds. an absent view file is created under the absent version.
func Place(loc future.Location, name model.ViewName, slug string, anchor document.Anchor, expectedVersion string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	view, err := snap.verifyView(dir, name, expectedVersion)
	if err != nil {
		return err
	}
	if _, ok := snap.Items[slug]; !ok {
		return &Refusal{Msg: fmt.Sprintf("no item named %s", slug)}
	}
	out, err := document.Place(view.Raw, slug, anchor)
	if err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s: %v", viewPath(dir, name), err)}
	}
	if bytes.Equal(out, view.Raw) {
		return nil
	}
	return shared.CompareAndWrite(viewPath(dir, name), expectedVersion, out)
}

// Unplace takes every line that names slug out of a view. a slug the view
// does not hold writes nothing; it need not name an item, so a line left
// by a deleted item can be removed too.
func Unplace(loc future.Location, name model.ViewName, slug, expectedVersion string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	view, err := snap.verifyView(dir, name, expectedVersion)
	if err != nil {
		return err
	}
	held, err := document.Contains(view.Raw, slug)
	if err != nil || !held {
		return err
	}
	out, err := document.Remove(view.Raw, slug)
	if err != nil {
		return err
	}
	return shared.CompareAndWrite(viewPath(dir, name), expectedVersion, out)
}

// SaveContent lands index.md verbatim under its hash. nothing else follows
// from it: a state written here is the item's state, and the view files are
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
// is refused whole, naming why, with the file untouched. the view files are
// not touched.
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
	out, changed, err := document.PatchFields(item.Raw, edits)
	if err != nil {
		return &Refusal{Msg: fmt.Sprintf("%s: %v", indexPath(dir, slug), err)}
	}
	if !changed {
		return nil
	}
	return shared.CompareAndWrite(indexPath(dir, slug), expectedHash, out)
}

// Delete removes the item's directory, everything in it included, and its
// lines in both view files. the guards are index.md's hash and both view
// versions, and nothing more: other files in the directory are not hashed.
// other items' links to it are left alone, so they are flagged.
func Delete(loc future.Location, slug, expectedHash, expectedRoadmap, expectedQueue string) error {
	dir := loc.Dir
	snap, err := Load(loc)
	if err != nil {
		return err
	}
	if _, err := snap.verifyItem(dir, slug, expectedHash); err != nil {
		return err
	}
	expected := map[model.ViewName]string{model.Roadmap: expectedRoadmap, model.Queue: expectedQueue}
	updates := map[model.ViewName][]byte{}
	for _, name := range []model.ViewName{model.Roadmap, model.Queue} {
		view, err := snap.verifyView(dir, name, expected[name])
		if err != nil {
			return err
		}
		held, err := document.Contains(view.Raw, slug)
		if err != nil {
			return err
		}
		if held {
			if updates[name], err = document.Remove(view.Raw, slug); err != nil {
				return err
			}
		}
	}

	if _, err := lstatPath(dir, slug); err != nil {
		return err
	}
	if err := os.RemoveAll(itemDir(dir, slug)); err != nil {
		return err
	}
	for _, name := range []model.ViewName{model.Roadmap, model.Queue} {
		if out, ok := updates[name]; ok {
			if err := shared.CompareAndWrite(viewPath(dir, name), expected[name], out); err != nil {
				return fmt.Errorf("%s deleted, but %s.yaml was not updated: %w", slug, name, err)
			}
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
	item, _ := document.ParseItem(raw, "")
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
