// Package filter reads one-line filter expressions, tests a project's items
// against them and says which fields they ask to see. the caller loads the
// items; nothing here reads a file or speaks HTTP.
package filter

import (
	"fmt"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

// Subject is one item as a filter sees it.
type Subject struct {
	Item    model.Item
	Body    string
	Summary *model.ItemSummary
}

// Expression is a parsed filter. without a test it selects everything.
type Expression struct {
	test test
	// Fields names what to show beside each title, in order.
	Fields []string
	// Hide holds lane options, which never affect Match.
	Hide []string
}

func (e Expression) Match(subject Subject) bool {
	return e.test == nil || e.test(&target{
		Subject: subject, text: []string{plain(subject.Item.Title), plain(subject.Body)},
	})
}

// target is a subject with its searchable text made ready once.
type target struct {
	Subject
	text []string
}

type test func(*target) bool

// plain is text as a word or phrase is matched against it: lower case, with
// every run of whitespace as one space.
func plain(text string) string {
	return strings.ToLower(strings.Join(strings.Fields(text), " "))
}

// Error is a filter that cannot be read. Column is the one-based character
// the trouble starts at.
type Error struct {
	Column  int
	Message string
}

func (e *Error) Error() string {
	return fmt.Sprintf("column %d: %s", e.Column, e.Message)
}

// Parse reads an expression over the fields vocabulary declares: what to
// select and, after a |, what to show. exclusion binds first, then AND, then
// OR, and terms side by side are joined by AND.
func Parse(text string, vocabulary model.Vocabulary) (Expression, *Error) {
	tokens, err := scan(text)
	if err != nil {
		return Expression{}, err
	}
	out := Expression{Fields: Standard()}
	var after []token
	at := slices.IndexFunc(tokens, func(t token) bool { return t.kind == pipe })
	if at >= 0 {
		after = tokens[at+1:]
		tokens = append(slices.Clone(tokens[:at]), token{kind: end, column: tokens[at].column})
	}
	if len(tokens) > 1 {
		p := parser{tokens: tokens, fields: fieldsOf(vocabulary)}
		if out.test, err = p.either(); err != nil {
			return Expression{}, err
		}
		if next := p.tokens[0]; next.kind != end {
			return Expression{}, &Error{next.column, "this ) closes nothing"}
		}
	}
	if at >= 0 {
		if err = out.display(after, vocabulary); err != nil {
			return Expression{}, err
		}
	}
	return out, nil
}

// display keeps the options out of the columns, wherever they are listed.
func (e *Expression) display(tokens []token, vocabulary model.Vocabulary) *Error {
	names := append(Fields(vocabulary), LaneOptions()...)
	e.Fields = []string{}
	for _, next := range tokens {
		switch {
		case next.kind == end:
			return nil
		case next.kind == pipe:
			return &Error{next.column, "a filter has one |. put quotes around text that holds one"}
		case !slices.Contains(names, next.written):
			return &Error{next.column, fmt.Sprintf("%s is not a field or lane option. after | write any of %s", next.written, strings.Join(names, ", "))}
		case slices.Contains(e.Fields, next.written) || next.name == "hide" && slices.Contains(e.Hide, next.value):
			return &Error{next.column, next.written + " is already listed"}
		case next.name == "hide":
			e.Hide = append(e.Hide, next.value)
		default:
			e.Fields = append(e.Fields, next.written)
		}
	}
	return nil
}

type kind int

const (
	end kind = iota
	term
	and
	or
	not
	open
	shut
	pipe
)

type token struct {
	kind   kind
	column int
	// name is what comes before the colon in name:value, and empty for text.
	name, value string
	// written is the token as typed.
	written string
}

// breaks reports whether r ends a word written without quotes.
func breaks(r rune) bool {
	return unicode.IsSpace(r) || r == '(' || r == ')' || r == '"' || r == '|'
}

// scan splits text into tokens and closes them with an end token.
func scan(text string) ([]token, *Error) {
	var tokens []token
	column := 1
	take := func(n int) string {
		taken := text[:n]
		text = text[n:]
		column += utf8.RuneCountInString(taken)
		return taken
	}
	word := func() string {
		if n := strings.IndexFunc(text, breaks); n >= 0 {
			return take(n)
		}
		return take(len(text))
	}
	for {
		take(len(text) - len(strings.TrimLeftFunc(text, unicode.IsSpace)))
		next := token{column: column}
		if text == "" {
			return append(tokens, next), nil
		}
		from := text
		switch text[0] {
		case '|':
			take(1)
			next.kind = pipe
		case '(':
			take(1)
			next.kind = open
		case ')':
			take(1)
			next.kind = shut
		case '-':
			take(1)
			next.kind = not
		case '"':
			value, n, ok := unquote(text)
			if !ok {
				return nil, &Error{column, "this quote is never closed"}
			}
			take(n)
			next.kind, next.value = term, value
		default:
			written := word()
			switch written {
			case "AND":
				next.kind = and
			case "OR":
				next.kind = or
			default:
				next.kind, next.value = term, written
				name, value, found := strings.Cut(written, ":")
				if !found || name == "" {
					break
				}
				next.name, next.value = name, value
				if value == "" && strings.HasPrefix(text, `"`) {
					value, n, ok := unquote(text)
					if !ok {
						return nil, &Error{column, "this quote is never closed"}
					}
					take(n)
					next.value = value
				}
			}
		}
		next.written = from[:len(from)-len(text)]
		tokens = append(tokens, next)
	}
}

// unquote reads the double-quoted string text opens with and its length as
// written. \" and \\ are a quote and a backslash; any other backslash is
// itself.
func unquote(text string) (string, int, bool) {
	var value strings.Builder
	for i := 1; i < len(text); i++ {
		switch {
		case text[i] == '"':
			return value.String(), i + 1, true
		case text[i] == '\\' && i+1 < len(text) && (text[i+1] == '"' || text[i+1] == '\\'):
			i++
		}
		value.WriteByte(text[i])
	}
	return "", 0, false
}

// Term writes name:value as Parse reads it, quoting a value that needs it.
func Term(name, value string) string {
	if value == "" || strings.IndexFunc(value, breaks) >= 0 {
		value = `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(value) + `"`
	}
	return name + ":" + value
}

type parser struct {
	tokens []token
	fields []field
}

func (p *parser) next() token {
	next := p.tokens[0]
	if next.kind != end {
		p.tokens = p.tokens[1:]
	}
	return next
}

// either reads terms joined by OR.
func (p *parser) either() (test, *Error) {
	left, err := p.both()
	if err != nil {
		return nil, err
	}
	for p.tokens[0].kind == or {
		p.next()
		right, err := p.both()
		if err != nil {
			return nil, err
		}
		first := left
		left = func(t *target) bool { return first(t) || right(t) }
	}
	return left, nil
}

// both reads terms joined by AND, written or implied.
func (p *parser) both() (test, *Error) {
	left, err := p.one()
	if err != nil {
		return nil, err
	}
	for {
		switch p.tokens[0].kind {
		case and:
			p.next()
		case term, not, open:
		default:
			return left, nil
		}
		right, err := p.one()
		if err != nil {
			return nil, err
		}
		first := left
		left = func(t *target) bool { return first(t) && right(t) }
	}
}

// one reads a term or a group, excluded or not.
func (p *parser) one() (test, *Error) {
	next := p.next()
	switch next.kind {
	case not:
		if kind := p.tokens[0].kind; kind != term && kind != open || p.tokens[0].column != next.column+1 {
			return nil, &Error{next.column, `- excludes the term right after it. put quotes around text that starts with -`}
		}
		excluded, err := p.one()
		if err != nil {
			return nil, err
		}
		return func(t *target) bool { return !excluded(t) }, nil
	case open:
		if p.tokens[0].kind == shut {
			return nil, &Error{next.column, "there is nothing between these parentheses"}
		}
		group, err := p.either()
		if err != nil {
			return nil, err
		}
		if p.next().kind != shut {
			return nil, &Error{next.column, "this ( is never closed"}
		}
		return group, nil
	case term:
		return next.test(p.fields)
	case and, or:
		return nil, &Error{next.column, `AND and OR go between two terms. put quotes around either to search for the word`}
	case shut:
		return nil, &Error{next.column, "a term is missing before this )"}
	default:
		return nil, &Error{next.column, "the filter ends where a term should be"}
	}
}

func (t token) test(fields []field) (test, *Error) {
	if t.name == "" {
		words := plain(t.value)
		if words == "" {
			return nil, &Error{t.column, "there is nothing between these quotes"}
		}
		return func(t *target) bool {
			return strings.Contains(t.text[0], words) || strings.Contains(t.text[1], words)
		}, nil
	}
	test, problem := lookup(fields, t.name, t.value)
	if problem != "" {
		return nil, &Error{t.column, problem}
	}
	return test, nil
}
