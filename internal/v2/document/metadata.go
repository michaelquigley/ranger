package document

import (
	"errors"
	"fmt"
	"strings"

	shared "github.com/michaelquigley/ranger/internal/document"
	"github.com/michaelquigley/ranger/internal/v2/model"
)

// ParseMetadata reads .ranger/metadata.yaml: one mapping with optional
// tags, subsystems and milestones string lists, kept in file order. a key
// left out is undeclared, and an explicit empty list is declared empty. the
// vocabulary reads whole or not at all, so a file with any problem offers
// no suggestions.
func ParseMetadata(raw []byte) (model.Vocabulary, error) {
	if err := shared.SingleDocument(raw); err != nil {
		return model.Vocabulary{}, err
	}
	// judged whole first, so a file that cannot be read as a mapping says
	// so in its own words, not as frontmatter.
	if _, err := shared.ParseFields(raw, nil, shared.DirectValues); err != nil {
		return model.Vocabulary{}, err
	}
	var schema struct {
		Tags       []string
		Subsystems []string
		Milestones []string
	}
	b := bindFields(raw, &schema, []string{"tags", "subsystems", "milestones"}, nil)
	if len(b.diagnostics) > 0 {
		return model.Vocabulary{}, errors.New(strings.Join(b.diagnostics, ", "))
	}
	list := func(name string, values []string) model.Suggestion {
		if !b.readable[name] {
			return model.Suggestion{}
		}
		return model.Suggestion{Declared: true, Values: append([]string{}, values...)}
	}
	return model.Vocabulary{
		Tags:       list("tags", schema.Tags),
		Subsystems: list("subsystems", schema.Subsystems),
		Milestones: list("milestones", schema.Milestones),
	}, nil
}

// CheckDirect refuses proposed index.md content whose frontmatter holds a
// YAML anchor or alias. any other malformation is left for the reader to
// flag, so a raw save can still land it, as it always could.
func CheckDirect(raw []byte) error {
	front, _, err := splitFrontmatter(raw, true)
	if err != nil {
		return nil
	}
	var refused *shared.AliasError
	if _, err := shared.ParseFields(front, nil, shared.DirectValues); errors.As(err, &refused) {
		return fmt.Errorf("frontmatter refused: %w", err)
	}
	return nil
}
