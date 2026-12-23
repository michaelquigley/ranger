package document

import (
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

const backtick = '\x60'

var (
	promptEnd  = regexp.MustCompile(`^ {0,3}##(?:[ \t]|$)`)
	checkbox   = regexp.MustCompile(`^\[([ xX])\][ \t]+[^ \t]`)
	listMarker = regexp.MustCompile(`^(?:[-+*]|([0-9]{1,9})[.)])(?:[ \t]|$)`)
	rule       = regexp.MustCompile(`^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$`)
	bareCR     = regexp.MustCompile(`\r[^\n]`)
	// blockStart is text that ends the paragraph above it.
	blockStart = regexp.MustCompile("^(?:#{1,6}(?:[ \\t]|$)|>|```|~~~|<!--)")
	inlineLink = regexp.MustCompile(`\[[^\[\]]*\]\([ \t]*(<[^<>]+>|[^() \t]+?)(?:[ \t]+(?:"[^"]*"|'[^']*'))?[ \t]*\)`)
)

// scanBody finds the prompt's tasks, placed by line and byte in body, and the
// items the whole body links to, in the order it first mentions them. a CR on
// its own starts a line in Markdown and not here, so a body with one offers no
// tasks.
func scanBody(body, slug string) ([]model.Task, []string) {
	var tasks []model.Task
	var targets []string
	var fence byte
	fenceLength := 0
	inPrompt, comment := true, false
	var list listItems
	number, next := 0, 0
	for line := range strings.SplitSeq(body, "\n") {
		number++
		at := next
		next += len(line) + 1
		line = strings.TrimSuffix(line, "\r")
		trimmed := strings.TrimSpace(line)
		if fence != 0 && !list.leaves(line) {
			length := runLength(trimmed, fence)
			if length >= fenceLength && length == len(trimmed) && !list.code(line) {
				fence = 0
			}
			continue
		}
		fence = 0
		if !comment {
			start, item := list.enter(line)
			text := line[start:]
			if text != "" && (text[0] == backtick || text[0] == '~') {
				length := runLength(text, text[0])
				if length >= 3 && (text[0] == '~' || !strings.ContainsRune(text[length:], backtick)) {
					fence, fenceLength = text[0], length
					continue
				}
			}
			if promptEnd.MatchString(line) {
				inPrompt = false
			}
			if match := checkbox.FindStringSubmatch(text); match != nil && item && inPrompt {
				tasks = append(tasks, model.Task{Line: number, Offset: at + start + 1, Checked: match[1] != " "})
			}
			comment = strings.HasPrefix(text, "<!--")
		}
		comment = comment && !strings.Contains(line, "-->")
		line = maskCodeSpans(line)
		for _, match := range inlineLink.FindAllStringSubmatchIndex(line, -1) {
			start := match[0]
			if escaped(line, start) || start > 0 && line[start-1] == '!' && !escaped(line, start-1) {
				continue
			}
			if target := resolveBodyTarget(slug, line[match[2]:match[3]]); target != "" && !slices.Contains(targets, target) {
				targets = append(targets, target)
			}
		}
	}
	if bareCR.MatchString(body) {
		tasks = nil
	}
	return tasks, targets
}

// listItems is the list items open above a line. they tell an indented
// subtask from a code example, as Markdown does.
type listItems struct {
	// content is the column each open item's text starts in, outermost first.
	content []int
	// paragraph is whether the line above was text that a line can continue
	// without its indentation.
	paragraph bool
}

// enter reads line's indentation and list markers and returns where its own
// text starts, and whether that text opens a list item. a line with no text of
// its own starts at its end: a blank one, or one indented far enough to be code
// or more of the paragraph above.
func (l *listItems) enter(line string) (start int, item bool) {
	at, column := indentation(line, 0, 0)
	if at == len(line) {
		l.paragraph = false
		return at, false
	}
	depth, outer := 0, 0
	for depth < len(l.content) && column >= l.content[depth] {
		outer = l.content[depth]
		depth++
	}
	if column-outer >= 4 {
		if !l.paragraph {
			l.content = l.content[:depth]
		}
		return len(line), false
	}
	for {
		text := line[at:]
		marker := listMarker.FindStringSubmatch(text)
		// a numbered item inside a paragraph is a list only from 1.
		inside := l.paragraph && depth == len(l.content) && !item
		if marker == nil || rule.MatchString(text) || inside && marker[1] != "" && marker[1] != "1" {
			ends := blockStart.MatchString(text) || rule.MatchString(text)
			if !l.paragraph || ends || item {
				l.content = l.content[:depth]
			}
			l.paragraph = !ends
			return at, item
		}
		width := len(strings.TrimRight(marker[0], " \t"))
		after, content := indentation(line, at+width, column+width)
		l.content = append(l.content[:depth], content)
		depth++
		item = true
		if after == len(line) || content-column-width > 4 {
			// an empty item, or one that opens with code.
			l.content[depth-1] = column + width + 1
			l.paragraph = false
			return len(line), item
		}
		at, column = after, content
	}
}

// leaves reports whether line is outside the innermost open item, where a
// fence opened in it ends whether or not it was closed.
func (l *listItems) leaves(line string) bool {
	at, column := indentation(line, 0, 0)
	return at < len(line) && len(l.content) > 0 && column < l.content[len(l.content)-1]
}

// code reports whether line is indented far enough past the innermost open item
// to be code, where a run of backticks does not close a fence.
func (l *listItems) code(line string) bool {
	_, column := indentation(line, 0, 0)
	if len(l.content) > 0 {
		column -= l.content[len(l.content)-1]
	}
	return column >= 4
}

// indentation skips the spaces and tabs in line from at, which is in column.
func indentation(line string, at, column int) (int, int) {
	for ; at < len(line); at++ {
		switch line[at] {
		case ' ':
			column++
		case '\t':
			column += 4 - column%4
		default:
			return at, column
		}
	}
	return at, column
}

// maskCodeSpans blanks matched backtick runs so code cannot introduce links.
// it keeps the label of an ordinary link parseable when it contains code.
func maskCodeSpans(line string) string {
	masked := []byte(line)
	for i := 0; i < len(line); {
		if line[i] != backtick || escaped(line, i) {
			i++
			continue
		}
		length := runLength(line[i:], backtick)
		start := i
		i += length
		for end := i; end < len(line); {
			offset := strings.IndexByte(line[end:], backtick)
			if offset == -1 {
				break
			}
			end += offset
			run := runLength(line[end:], backtick)
			end += run
			if run == length {
				for j := start; j < end; j++ {
					masked[j] = ' '
				}
				i = end
				break
			}
		}
	}
	return string(masked)
}

func runLength(text string, marker byte) int {
	i := 0
	for i < len(text) && text[i] == marker {
		i++
	}
	return i
}

func escaped(line string, index int) bool {
	backslashes := 0
	for i := index - 1; i >= 0 && line[i] == '\\'; i-- {
		backslashes++
	}
	return backslashes%2 == 1
}

func resolveBodyTarget(slug, destination string) string {
	destination = strings.TrimSuffix(strings.TrimPrefix(destination, "<"), ">")
	target, err := url.Parse(destination)
	if err != nil || target.IsAbs() || target.Host != "" || target.Path == "" || strings.HasPrefix(target.Path, "/") {
		return ""
	}
	const future = "/docs/future/"
	resolved := path.Join(future, slug, target.Path)
	relative, withinFuture := strings.CutPrefix(resolved, future)
	name, _, _ := strings.Cut(relative, "/")
	if !withinFuture || name == slug || strings.HasPrefix(name, ".") {
		return ""
	}
	return name
}
