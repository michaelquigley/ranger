// Package workspace composes document operations into the spec's gestures
// against a discovered repository root and its resolved docs/future. stateless: every Load is a fresh
// read, because files are the truth and other writers never stop.
package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/model"
)

// RoadmapRel is the roadmap directory's logical location, relative to the
// root. on disk it is roadmapName under the resolved docs/future.
const RoadmapRel = future.Rel + "/" + roadmapName

const roadmapName = "roadmap"

// capturePrefix marks in-flight capture temp files; enumeration skips them.
const capturePrefix = ".capture-"

// rangerRel is the tool-state subdirectory inside the roadmap directory —
// ranger's own files, published with the roadmap so ranking and saved
// lenses travel with the cards.
const rangerRel = ".ranger"

// orderName is the ranking sidecar's filename. it lives in .ranger/; before
// that directory existed it sat beside the items at the roadmap root, which
// is the only thing legacy about a legacy order file — the name never moved.
const orderName = "order.yaml"

// orderRel names the order document in errors the operator reads, so a
// repository-level refusal points at the file it means.
const orderRel = rangerRel + "/" + orderName

// Workspace is a resolved location and nothing more — no snapshot lives
// here.
type Workspace struct {
	loc future.Location
}

// New returns a workspace over a resolved location.
func New(loc future.Location) *Workspace {
	return &Workspace{loc: loc}
}

// Location returns the workspace's root and resolved docs/future.
func (w *Workspace) Location() future.Location { return w.loc }

func (w *Workspace) roadmapDir() string {
	return filepath.Join(w.loc.Dir, roadmapName)
}

func (w *Workspace) itemPath(filename string) string {
	return filepath.Join(w.roadmapDir(), filename)
}

// rangerDir is the roadmap's tool-state subdirectory, created on demand by
// the two writes that put files in it.
func (w *Workspace) rangerDir() string {
	return filepath.Join(w.roadmapDir(), rangerRel)
}

func (w *Workspace) orderPath() string {
	return filepath.Join(w.rangerDir(), orderName)
}

// legacyOrderPath is where the ranking sat before .ranger/ existed.
func (w *Workspace) legacyOrderPath() string {
	return filepath.Join(w.roadmapDir(), orderName)
}

// filtersPath is the saved-filters sidecar, beside order.yaml in .ranger/.
func (w *Workspace) filtersPath() string {
	return filepath.Join(w.rangerDir(), "filters.yaml")
}

// mkRangerDir creates the tool-state directory for a write that needs it.
// nothing else creates it: a roadmap with neither ranking nor saved filters
// never grows a .ranger/ it has no use for.
func (w *Workspace) mkRangerDir() error {
	return os.MkdirAll(w.rangerDir(), 0o755)
}

// DiscoverRoot finds the repository root by a single upward walk from
// startDir. at each ancestor, a symlink at docs/future claims the root,
// whether or not its target is there. otherwise docs/future/roadmap/ or
// docs/future/.ranger/ claims it. failing that, an entry named .git stops
// the walk at the repository boundary. exhaustion falls back to startDir.
func DiscoverRoot(startDir string) string {
	return discoverRoot(startDir, "")
}

// discoverRoot is DiscoverRoot's walk with a ceiling: it checks stopAt and
// walks no higher, and with stopAt empty it walks to the filesystem root.
// the ceiling exists for the no-markers test, which would otherwise depend
// on whatever sits above its temp directory on the host, such as the empty
// /tmp/.git a sandboxed agent session creates.
func discoverRoot(startDir, stopAt string) string {
	dir := startDir
	for {
		futureDir := filepath.Join(dir, filepath.FromSlash(future.Rel))
		if info, err := os.Lstat(futureDir); err == nil && info.Mode()&os.ModeSymlink != 0 {
			return dir
		}
		if info, err := os.Stat(filepath.Join(futureDir, roadmapName)); err == nil && info.IsDir() {
			return dir
		}
		if info, err := os.Lstat(filepath.Join(futureDir, ".ranger")); err == nil && (info.IsDir() || info.Mode()&os.ModeSymlink != 0) {
			return dir
		}
		if _, err := os.Lstat(filepath.Join(dir, ".git")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir || dir == stopAt {
			return startDir
		}
		dir = parent
	}
}

// Item is one enumerated roadmap file: raw bytes, guard hash, parsed doc.
type Item struct {
	Filename string
	Raw      []byte
	Hash     string
	Doc      *document.ItemDoc
}

// Snapshot is one fresh read of the workspace.
type Snapshot struct {
	Items []Item
	// Order is nil when no .ranger/order.yaml exists; OrderVersion is its
	// guard token, the absent sentinel included.
	Order        *document.OrderDoc
	OrderRaw     []byte
	OrderVersion string

	// Filters is the saved-filter set from .ranger/filters.yaml, and
	// FiltersVersion its guard token, the absent sentinel included. an
	// unreadable file degrades to FiltersVersion "" — unknown, never a
	// board failure, because a broken lens must not take down the board
	// it views.
	Filters        []document.SavedFilter
	FiltersVersion string

	byName map[string]*Item
}

// migrateOrder relocates a pre-.ranger/ order.yaml from the roadmap root
// into .ranger/, in place, once. it is a move, never a rewrite: the
// operator's bytes cross unchanged, so comments, spacing, and inert lines
// all survive and git reads the working-tree change as the rename it is.
// this is the one write ranger performs without being asked for it — the
// alternative is a board that silently drops the ranking of every roadmap
// written before the move.
//
// the move goes through the no-clobber funnel, so a .ranger/order.yaml
// already in place wins by refusal rather than by a hopeful check: a
// collision leaves the stray legacy file exactly where it sits, for the
// operator to resolve, because past this migration that state can only be
// hand-made. a collision and a vanished source are both success — the
// ranking arrived, whether by our hand or a concurrent loader's.
func (w *Workspace) migrateOrder() error {
	if _, err := os.Lstat(w.legacyOrderPath()); err != nil {
		return nil
	}
	if err := w.mkRangerDir(); err != nil {
		return err
	}
	var collision *document.CollisionError
	if err := document.FinalizeLink(w.legacyOrderPath(), w.orderPath()); err != nil &&
		!errors.As(err, &collision) && !os.IsNotExist(err) {
		return err
	}
	return nil
}

// Load enumerates roadmap/*.md (flat, skipping capture temps and
// directories) and reads .ranger/order.yaml, migrating a legacy one into
// place first. a missing or unreadable roadmap directory, an unreadable
// order.yaml, and a migration that can't complete are repository-level
// errors; any single bad item degrades to a flagged card instead.
func (w *Workspace) Load() (*Snapshot, error) {
	entries, err := os.ReadDir(w.roadmapDir())
	if err != nil {
		return nil, fmt.Errorf("roadmap directory: %w", err)
	}
	if err := w.migrateOrder(); err != nil {
		return nil, fmt.Errorf("migrating order.yaml into %s: %w", rangerRel, err)
	}

	s := &Snapshot{byName: map[string]*Item{}, OrderVersion: document.VersionAbsent}
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".md") || strings.HasPrefix(name, capturePrefix) {
			continue
		}
		raw, err := os.ReadFile(w.itemPath(name))
		if err != nil {
			return nil, fmt.Errorf("item %s: %w", name, err)
		}
		s.Items = append(s.Items, Item{
			Filename: name,
			Raw:      raw,
			Hash:     document.Hash(raw),
			Doc:      document.ParseItem(raw),
		})
	}
	sort.Slice(s.Items, func(i, j int) bool { return s.Items[i].Filename < s.Items[j].Filename })
	for i := range s.Items {
		s.byName[s.Items[i].Filename] = &s.Items[i]
	}

	orderRaw, err := os.ReadFile(w.orderPath())
	switch {
	case err == nil:
		doc, err := document.ParseOrder(orderRaw)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", orderRel, err)
		}
		s.Order = doc
		s.OrderRaw = orderRaw
		s.OrderVersion = document.Hash(orderRaw)
	case os.IsNotExist(err):
		// absence is a version
	default:
		return nil, fmt.Errorf("%s: %w", orderRel, err)
	}

	filtersRaw, err := os.ReadFile(w.filtersPath())
	switch {
	case err == nil:
		if filters, err := document.ParseFilters(filtersRaw); err == nil {
			s.Filters = filters
			s.FiltersVersion = document.Hash(filtersRaw)
		}
	case os.IsNotExist(err):
		s.FiltersVersion = document.VersionAbsent
	}
	return s, nil
}

// SaveFilters replaces the saved-filter set whole. filters.yaml is
// tool-rendered, so the write is a fresh render under the version guard,
// never a patch; the .ranger directory is created on first save.
func (w *Workspace) SaveFilters(filters []document.SavedFilter, expectedVersion string) error {
	if err := w.mkRangerDir(); err != nil {
		return err
	}
	return document.CompareAndWrite(w.filtersPath(), expectedVersion, document.RenderFilters(filters))
}

// Item returns the named item from the snapshot.
func (s *Snapshot) Item(filename string) (*Item, bool) {
	it, ok := s.byName[filename]
	return it, ok
}

// Cards classifies every item for the ordering computation, flags included.
func (s *Snapshot) Cards() []model.CardInput {
	cards := make([]model.CardInput, 0, len(s.Items))
	for _, it := range s.Items {
		var flags []model.Flag
		if it.Doc.Malformed {
			flags = append(flags, model.Flag{
				Kind:       model.FlagMalformed,
				Diagnostic: strings.Join(it.Doc.Diagnostics, "; "),
			})
		}
		if it.Doc.TitleOK && model.MismatchesSlug(it.Filename, it.Doc.Title) {
			flags = append(flags, model.Flag{
				Kind:       model.FlagFilenameMismatch,
				Diagnostic: fmt.Sprintf("filename is not slug(%q)", it.Doc.Title),
			})
		}
		cards = append(cards, model.CardInput{
			Filename: it.Filename,
			Title:    it.Doc.Title,
			State:    it.Doc.State,
			Created:  it.Doc.Created,
			Flags:    flags,
		})
	}
	return cards
}

// Lanes returns the order document's lanes, nil-safe.
func (s *Snapshot) Lanes() map[model.State][]string {
	if s.Order == nil {
		return nil
	}
	return s.Order.Lanes
}

// Board computes the board from this snapshot.
func (s *Snapshot) Board() model.Board {
	return model.ComputeBoard(s.Cards(), s.Lanes())
}

// verifyItem returns the named item after checking the caller's guard hash
// against this fresh read.
func (s *Snapshot) verifyItem(w *Workspace, filename, expectedHash string) (*Item, error) {
	it, ok := s.byName[filename]
	if !ok {
		return nil, &document.ConflictError{Path: w.itemPath(filename), Expected: expectedHash, Actual: document.VersionAbsent}
	}
	if it.Hash != expectedHash {
		return nil, &document.ConflictError{Path: w.itemPath(filename), Expected: expectedHash, Actual: it.Hash}
	}
	return it, nil
}

// verifyOrder checks the caller's order version against this fresh read.
func (s *Snapshot) verifyOrder(w *Workspace, expectedVersion string) error {
	if s.OrderVersion != expectedVersion {
		return &document.ConflictError{Path: w.orderPath(), Expected: expectedVersion, Actual: s.OrderVersion}
	}
	return nil
}
