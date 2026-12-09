package document

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"

	"gopkg.in/yaml.v3"
)

// Rule says how a read treats YAML anchors and aliases. v1 resolves them
// against the whole tree; v2 requires every value to be written directly.
type Rule int

const (
	// ResolveAliases reads an alias as the value its anchor names.
	ResolveAliases Rule = iota
	// DirectValues refuses the whole document at any anchor or alias,
	// including an unused anchor or one under an unclaimed key.
	DirectValues
)

// AliasError is a document refused under DirectValues. Ref is the first
// offending anchor (`&name`) or alias (`*name`) as written.
type AliasError struct {
	Ref string
}

func (e *AliasError) Error() string {
	return fmt.Sprintf("YAML anchors and aliases are not read (found %s); write the value directly", e.Ref)
}

var unknownAnchor = regexp.MustCompile(`unknown anchor '([^']*)' referenced`)

// unmarshal runs pass 1 under rule. the parser refuses an alias whose
// anchor is missing before any tree exists, so under DirectValues that
// failure is reported as the alias it is, not as a syntax error.
// ResolveAliases reads the first document and ignores the rest of the
// stream, as yaml.Unmarshal does. DirectValues reads the whole stream, so
// no anchor can hide in a later document: it accepts empty trailing
// documents and refuses a later document containing data. `...` ends the
// current document, and a trailing `--- # note` can start an empty one.
func unmarshal(raw []byte, rule Rule) (*yaml.Node, error) {
	var root yaml.Node
	if rule == ResolveAliases {
		if err := yaml.Unmarshal(raw, &root); err != nil {
			return nil, err
		}
		return &root, nil
	}
	decoder := yaml.NewDecoder(bytes.NewReader(raw))
	if err := decoder.Decode(&root); err != nil && !errors.Is(err, io.EOF) {
		if match := unknownAnchor.FindStringSubmatch(err.Error()); match != nil {
			return nil, &AliasError{Ref: "*" + match[1]}
		}
		return nil, err
	}
	if ref := firstAnchorOrAlias(&root); ref != "" {
		return nil, &AliasError{Ref: ref}
	}
	for {
		var next yaml.Node
		err := decoder.Decode(&next)
		if errors.Is(err, io.EOF) {
			return &root, nil
		}
		if err != nil {
			return nil, errors.New("content follows the end of the first YAML document; ranger reads one document")
		}
		if !emptyDocument(&next) {
			return nil, fmt.Errorf("line %d: a second YAML document begins here; ranger reads one document", next.Line)
		}
	}
}

// emptyDocument is a document with nothing in it: a bare `---` followed by
// blank lines or comments decodes as one holding an empty null.
func emptyDocument(n *yaml.Node) bool {
	if len(n.Content) == 0 {
		return true
	}
	c := n.Content[0]
	return len(n.Content) == 1 && c.Kind == yaml.ScalarNode && c.Tag == "!!null" && c.Value == "" && c.Anchor == ""
}

// firstAnchorOrAlias walks every node, keys included, in document order.
// comments and quoted text are scalar content, never anchors.
func firstAnchorOrAlias(n *yaml.Node) string {
	if n.Anchor != "" {
		return "&" + n.Anchor
	}
	if n.Kind == yaml.AliasNode {
		return "*" + n.Value
	}
	for _, c := range n.Content {
		if ref := firstAnchorOrAlias(c); ref != "" {
			return ref
		}
	}
	return ""
}

// SingleDocument checks that raw is one YAML document written as a bare
// mapping: no document-start marker anywhere, and nothing but blank lines
// and comments after a document-end marker. both markers are recognized
// only at column 0, where YAML allows nothing else to begin with them, so a
// quoted "---" or a commented one is ordinary content.
func SingleDocument(raw []byte) error {
	ended := 0
	for i, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSuffix(line, "\r")
		switch {
		case marker(line, "---"):
			return fmt.Errorf("line %d: document-start marker (---); remove it, the file is one mapping", i+1)
		case ended > 0:
			trimmed := strings.TrimSpace(line)
			if trimmed != "" && !strings.HasPrefix(trimmed, "#") {
				key, _, _ := strings.Cut(trimmed, ":")
				return fmt.Errorf("line %d: %s is outside the mapping, after the document-end marker (...) on line %d", i+1, key, ended)
			}
		case marker(line, "..."):
			ended = i + 1
		}
	}
	return nil
}

func marker(line, mark string) bool {
	rest, ok := strings.CutPrefix(line, mark)
	return ok && (rest == "" || rest[0] == ' ' || rest[0] == '\t')
}
