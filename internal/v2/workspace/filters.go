package workspace

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/future"
	"github.com/michaelquigley/ranger/internal/v2/document"
	"github.com/michaelquigley/ranger/internal/v2/filter"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

const filtersRel = rangerRel + "/filters.yaml"

// FilterFile is the optional saved filters. an unreadable one has an error,
// no entries and no version, and refuses every edit.
type FilterFile struct {
	document.Filters
	Version string
	Err     error
	raw     []byte
}

// LoadFilters reads the saved filters. a file that cannot be read is the
// caller's to report; it never fails the project.
func LoadFilters(loc future.Location) FilterFile {
	raw, err := readFile(loc.Dir, filtersRel)
	version := shared.VersionAbsent
	if err == nil {
		version = shared.Hash(raw)
	} else if !os.IsNotExist(err) {
		return FilterFile{Err: err}
	}
	filters, err := document.ParseFilters(raw)
	if err != nil {
		return FilterFile{Err: fmt.Errorf("%s: %w", filepath.Join(loc.Dir, filtersRel), err)}
	}
	return FilterFile{Filters: filters, Version: version, raw: raw}
}

// Expression is the filter saved under name, parsed over vocabulary.
func (f FilterFile) Expression(name string, vocabulary model.Vocabulary) (filter.Expression, error) {
	if f.Err != nil {
		return filter.Expression{}, f.Err
	}
	names := make([]string, 0, len(f.Entries))
	for _, entry := range f.Entries {
		if entry.Name == name {
			parsed, err := ParseSaved(entry.Expression, vocabulary)
			if err != nil {
				return filter.Expression{}, fmt.Errorf("saved filter %q: %w", name, err)
			}
			return parsed, nil
		}
		names = append(names, entry.Name)
	}
	if len(names) == 0 {
		return filter.Expression{}, fmt.Errorf("there is no filter named %q, and none are saved", name)
	}
	return filter.Expression{}, fmt.Errorf("there is no filter named %q. the saved filters are %s", name, strings.Join(names, ", "))
}

// ParseSaved reads an expression that has a name. an empty one would only be
// Everything again.
func ParseSaved(expression string, vocabulary model.Vocabulary) (filter.Expression, *filter.Error) {
	if strings.TrimSpace(expression) == "" {
		return filter.Expression{}, &filter.Error{Column: 1, Message: "the filter is empty"}
	}
	return filter.Parse(expression, vocabulary)
}

// SaveFilter saves expression under name, replacing the one it had.
func SaveFilter(loc future.Location, name, expression, expectedVersion string) error {
	name, expression = strings.TrimSpace(name), strings.TrimSpace(expression)
	vocabulary, _ := loadVocabulary(loc.Dir)
	if _, err := ParseSaved(expression, vocabulary); err != nil {
		return &Refusal{Msg: err.Error()}
	}
	if strings.ContainsAny(expression, "\r\n") {
		return &Refusal{Msg: "write the filter on one line"}
	}
	return editFilters(loc, expectedVersion, func(f document.Filters) ([]byte, error) { return f.Save(name, expression) })
}

func RenameFilter(loc future.Location, name, to, expectedVersion string) error {
	to = strings.TrimSpace(to)
	return editFilters(loc, expectedVersion, func(f document.Filters) ([]byte, error) { return f.Rename(name, to) })
}

func RemoveFilter(loc future.Location, name, expectedVersion string) error {
	return editFilters(loc, expectedVersion, func(f document.Filters) ([]byte, error) { return f.Remove(name) })
}

// SetDefaultFilter chooses the filter view opens on. an empty name clears it.
func SetDefaultFilter(loc future.Location, view model.ViewName, name, expectedVersion string) error {
	return editFilters(loc, expectedVersion, func(f document.Filters) ([]byte, error) { return f.SetDefault(view, name) })
}

func editFilters(loc future.Location, expectedVersion string, edit func(document.Filters) ([]byte, error)) error {
	path := filepath.Join(loc.Dir, filtersRel)
	current := LoadFilters(loc)
	if current.Err != nil {
		return &Refusal{Msg: current.Err.Error()}
	}
	if current.Version != expectedVersion {
		return &shared.ConflictError{Path: path, Expected: expectedVersion, Actual: current.Version}
	}
	out, err := edit(current.Filters)
	if err != nil {
		return &Refusal{Msg: err.Error()}
	}
	if bytes.Equal(out, current.raw) {
		return nil
	}
	return shared.CompareAndWrite(path, expectedVersion, out)
}
