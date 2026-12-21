package workspace

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

const searchesRel = RangerRel + "/searches.yaml"

type SavedSearchFile struct {
	document.SavedSearches
	Version string
	Err     error
	raw     []byte
}

// LoadSavedSearches reads the shortcut file alongside the project. a
// refused file affects only shortcuts and the gestures that edit them.
func LoadSavedSearches(root string) SavedSearchFile {
	raw, err := readFile(root, searchesRel)
	switch {
	case os.IsNotExist(err):
		return SavedSearchFile{Version: shared.VersionAbsent}
	case err != nil:
		return SavedSearchFile{Err: err}
	}
	doc, err := document.ParseSavedSearches(raw)
	if err != nil {
		return SavedSearchFile{Err: fmt.Errorf("%s: %w", filepath.Join(root, searchesRel), err)}
	}
	return SavedSearchFile{SavedSearches: doc, Version: shared.Hash(raw), raw: raw}
}

func SaveSearch(root string, search model.SavedSearch, expectedVersion string) error {
	search.Name = strings.TrimSpace(search.Name)
	return editSavedSearches(root, expectedVersion, func(doc document.SavedSearches) ([]byte, error) {
		return doc.Upsert(search)
	})
}

func RemoveSearch(root, name, expectedVersion string) error {
	return editSavedSearches(root, expectedVersion, func(doc document.SavedSearches) ([]byte, error) {
		return doc.Remove(name)
	})
}

func editSavedSearches(root, expectedVersion string, edit func(document.SavedSearches) ([]byte, error)) error {
	path := filepath.Join(root, searchesRel)
	current := LoadSavedSearches(root)
	if current.Err != nil {
		return &Refusal{Msg: current.Err.Error()}
	}
	if current.Version != expectedVersion {
		return &shared.ConflictError{Path: path, Expected: expectedVersion, Actual: current.Version}
	}
	out, err := edit(current.SavedSearches)
	if err != nil {
		return &Refusal{Msg: err.Error()}
	}
	if bytes.Equal(out, current.raw) {
		return nil
	}
	return shared.CompareAndWrite(path, expectedVersion, out)
}
