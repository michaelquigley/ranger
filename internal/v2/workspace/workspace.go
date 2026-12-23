// Package workspace detects the file convention and loads a fresh v2 project
// from disk.
package workspace

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/michaelquigley/df/dd"
	"github.com/michaelquigley/ranger/internal/config"
	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// FutureRel is the logical location of every v2 path. the paths below are
// relative to the directory that stands for it, which a link at
// docs/future may put in another checkout.
const (
	FutureRel   = future.Rel
	rangerRel   = ".ranger"
	versionRel  = rangerRel + "/version.yaml"
	orderRel    = rangerRel + "/order.yaml"
	metadataRel = rangerRel + "/metadata.yaml"
)

type Convention int

const (
	V1 Convention = 1
	V2 Convention = 2
)

// Detect returns the convention version for a resolved location. the v2
// marker takes precedence over any directory named roadmap.
func Detect(loc future.Location) (Convention, error) {
	dir := loc.Dir
	marker := filepath.Join(dir, versionRel)
	info, err := lstatPath(dir, rangerRel)
	if os.IsNotExist(err) || err == nil && !info.IsDir() {
		return V1, nil
	}
	if err != nil {
		return 0, err
	}
	raw, err := readFile(dir, versionRel)
	if err != nil {
		return 0, err
	}
	fields, err := shared.ParseFields(raw, []string{"version"}, shared.DirectValues)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", marker, err)
	}
	var schema struct{ Version string }
	if len(fields) != 1 || fields[0].Err != nil || fields[0].Value == nil {
		return 0, fmt.Errorf("%s: expected version: 2", marker)
	}
	if err := dd.Bind(&schema, map[string]any{"version": fields[0].Value}); err != nil {
		return 0, fmt.Errorf("%s: %w", marker, err)
	}
	if schema.Version != "2" {
		return 0, fmt.Errorf("%s: expected version: 2, got %q", marker, schema.Version)
	}
	return V2, nil
}

type Item struct {
	model.Item
	Raw   []byte
	Hash  string
	Body  string
	Files []string
}

// OrderFile is the optional shared order. an unreadable one has an error, no
// entries and no version.
type OrderFile struct {
	document.Order
	Raw     []byte
	Version string
	Err     error
}

// Snapshot is one read of a project. Vocabulary is what its items and filters
// were read with, and VocabularyProblems names each vocabulary file that could
// not be.
type Snapshot struct {
	Items              map[string]Item
	Order              OrderFile
	Project            model.Project
	Vocabulary         model.Vocabulary
	VocabularyProblems []string
}

// Matching lists the items expression selects, by slug.
func (s *Snapshot) Matching(expression filter.Expression) []string {
	var slugs []string
	for _, slug := range slices.Sorted(maps.Keys(s.Items)) {
		item := s.Items[slug]
		if expression.Match(filter.Subject{Item: item.Item, Body: item.Body, Summary: s.Project.Items[slug]}) {
			slugs = append(slugs, slug)
		}
	}
	return slugs
}

// FilterTerms lists the terms a filter of this project can be completed with.
func (s *Snapshot) FilterTerms() []string {
	items := make([]model.Item, 0, len(s.Items))
	for _, item := range s.Items {
		items = append(items, item.Item)
	}
	return filter.Terms(items, s.Vocabulary)
}

// Load reads the project at loc after Detect has returned V2. an
// unreadable order leaves every lane by date with the error on Order, and an
// item document error lives on its item.
func Load(loc future.Location) (*Snapshot, error) {
	dir := loc.Dir
	if _, err := lstatPath(dir, versionRel); err != nil {
		return nil, err
	}
	entries, err := readDir(dir, "")
	if err != nil {
		return nil, fmt.Errorf("future directory: %w", err)
	}

	snapshot := &Snapshot{Items: map[string]Item{}}
	snapshot.Vocabulary, snapshot.VocabularyProblems = loadVocabulary(dir)
	items := map[string]model.Item{}
	directories := map[string]bool{}
	for _, entry := range entries {
		slug := entry.Name()
		if !entry.IsDir() || strings.HasPrefix(slug, ".") {
			continue
		}
		directories[slug] = true
		item, exists := loadItem(dir, slug, snapshot.Vocabulary)
		if exists {
			snapshot.Items[slug] = item
			items[slug] = item.Item
		}
	}
	snapshot.Order = loadOrder(dir)
	snapshot.Project = model.ComputeProject(items, directories, snapshot.Order.Entries)
	return snapshot, nil
}

func loadItem(base, slug string, vocabulary model.Vocabulary) (Item, bool) {
	dir := slug
	raw, err := readFile(base, filepath.Join(dir, "index.md"))
	if os.IsNotExist(err) || errors.Is(err, errSymlink) {
		return Item{}, false
	}
	var item Item
	if err != nil {
		item.Diagnostics = []string{fmt.Sprintf("index.md: %v", err)}
	} else {
		item.Raw, item.Hash = raw, shared.Hash(raw)
		item.Item, item.Body = document.ParseItem(raw, slug, vocabulary)
		if item.Document != nil {
			item.Document.Message = "index.md: " + item.Document.Message
		}
	}

	design, err := lstatPath(base, filepath.Join(dir, "design.md"))
	item.HasDesign = err == nil && !design.IsDir()
	raw, err = readFile(base, filepath.Join(dir, "plan.md"))
	switch {
	case err == nil:
		plan, parseErr := document.ParsePlan(raw)
		if parseErr == nil {
			item.Plan = &plan
		} else {
			item.PlanError = parseErr.Error()
		}
	case !os.IsNotExist(err) && !errors.Is(err, errSymlink):
		item.PlanError = err.Error()
	}
	item.Stages = loadStages(base, dir)
	item.Files = itemFiles(base, dir)
	return item, true
}

func loadStages(base, dir string) map[string]model.Stage {
	dir = filepath.Join(dir, "stages")
	entries, _ := readDir(base, dir)
	stages := map[string]model.Stage{}
	for _, entry := range entries {
		filename := entry.Name()
		if !strings.HasSuffix(filename, ".md") {
			continue
		}
		raw, err := readFile(base, filepath.Join(dir, filename))
		if errors.Is(err, errSymlink) {
			continue
		}
		var stage model.Stage
		if err == nil {
			stage, err = document.ParseStage(raw)
		}
		if err != nil {
			stage.Error = err.Error()
		}
		stages[strings.TrimSuffix(filename, ".md")] = stage
	}
	return stages
}

func itemFiles(base, dir string) []string {
	var files []string
	var visit func(string)
	visit = func(subdir string) {
		entries, _ := readDir(base, filepath.Join(dir, subdir))
		for _, entry := range entries {
			if entry.Type()&os.ModeSymlink != 0 {
				continue
			}
			name := entry.Name()
			relative := filepath.Join(subdir, name)
			if entry.IsDir() {
				if !strings.HasPrefix(name, ".") {
					visit(relative)
				}
			} else if relative != "index.md" {
				files = append(files, filepath.ToSlash(relative))
			}
		}
	}
	visit("")
	return files
}

func loadOrder(base string) OrderFile {
	raw, err := readFile(base, orderRel)
	switch {
	case os.IsNotExist(err):
		return OrderFile{Version: shared.VersionAbsent}
	case err != nil:
		return OrderFile{Err: err}
	}
	order, err := document.ParseOrder(raw)
	if err != nil {
		return OrderFile{Raw: raw, Err: fmt.Errorf("%s: %w", filepath.Join(base, orderRel), err)}
	}
	return OrderFile{Order: order, Raw: raw, Version: shared.Hash(raw)}
}

// loadVocabulary reads the project's metadata.yaml over the shared one beside
// the daemon's config, unless a readable project file opts out of it. each is
// optional. one that cannot be read is a problem that names it, and the other
// is used alone. it never fails the project or an item.
func loadVocabulary(dir string) (model.Vocabulary, []string) {
	var problems []string
	local, err := parseVocabulary(filepath.Join(dir, metadataRel), func() ([]byte, error) { return readFile(dir, metadataRel) })
	if err != nil {
		problems = append(problems, err.Error())
	}
	if !local.Inherit {
		return local.Vocabulary, problems
	}
	// the shared file is the operator's own, so a link there is followed, as
	// it is for the config.
	path, err := config.UserPath("metadata.yaml")
	if err != nil {
		return local.Vocabulary, append(problems, fmt.Sprintf("shared metadata.yaml: %v", err))
	}
	common, err := parseVocabulary(path, func() ([]byte, error) { return os.ReadFile(path) })
	if err != nil {
		problems = append(problems, err.Error())
	}
	return local.Over(common.Vocabulary), problems
}

// parseVocabulary reads one file. an absent or unreadable one declares
// nothing and opts out of nothing.
func parseVocabulary(path string, read func() ([]byte, error)) (document.Metadata, error) {
	raw, err := read()
	if os.IsNotExist(err) {
		return document.Metadata{Inherit: true}, nil
	}
	if err != nil {
		return document.Metadata{Inherit: true}, err
	}
	metadata, err := document.ParseMetadata(raw)
	if err != nil {
		return document.Metadata{Inherit: true}, fmt.Errorf("%s: %w", path, err)
	}
	return metadata, nil
}
