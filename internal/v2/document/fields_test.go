package document

import (
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

func str(s string) *string                     { return &s }
func list(s ...string) *[]string               { l := append([]string{}, s...); return &l }
func one(name, value string) map[string]string { return map[string]string{name: value} }
func many(name string, values ...string) map[string][]string {
	return map[string][]string{name: append([]string{}, values...)}
}

// slots is a project that declares the fields these files use.
var slots = model.Vocabulary{Slots: []model.Slot{
	{Name: "subsystem", Many: true}, {Name: "milestone"}, {Name: "source"},
}}

func patched(t *testing.T, raw string, edits FieldEdits) string {
	t.Helper()
	out, changed, err := PatchFields([]byte(raw), edits, slots)
	if err != nil {
		t.Fatalf("PatchFields = %v", err)
	}
	if changed == (string(out) == raw) {
		t.Errorf("changed = %v, but the bytes say otherwise", changed)
	}
	return string(out)
}

func refused(t *testing.T, raw string, edits FieldEdits, want ...string) {
	t.Helper()
	out, changed, err := PatchFields([]byte(raw), edits, slots)
	if err == nil {
		t.Fatalf("PatchFields succeeded, want a refusal:\n%s", out)
	}
	if out != nil || changed {
		t.Errorf("a refusal returned bytes: %q, %v", out, changed)
	}
	for _, w := range want {
		if !strings.Contains(err.Error(), w) {
			t.Errorf("err = %v, want it to mention %q", err, w)
		}
	}
}

// a hand-authored item: a commented list, fields ranger does not claim, a
// key-line comment and a multi-section body.
const handAuthored = `---
title: Hand authored item
state: pending   # triaged 12-01
created: 2026-11-20
kind: story
tags:
  - spike   # first look
  # docs came later
  - docs
x-owner: michael
milestone: v0.1.x
x-notes: |
  kept as written
---

The prompt, with a [link](../other-item/index.md).

- [ ] an open thing

## why

Because.

## background

Longer.
`

func TestMilestoneOnlyEditChangesOneLine(t *testing.T) {
	got := patched(t, handAuthored, FieldEdits{One: one("milestone", "v0.2.x")})
	if want := strings.Replace(handAuthored, "milestone: v0.1.x\n", "milestone: v0.2.x\n", 1); got != want {
		t.Errorf("got\n%s\nwant\n%s", got, want)
	}
}

func TestEditsAddAndClearKeys(t *testing.T) {
	const fresh = "---\ntitle: Captured\nstate: inbox\ncreated: 2026-12-09\n---\n\nprompt\n"
	got := patched(t, fresh, FieldEdits{
		Tags: list("spike", "a: b"), Many: many("subsystem", "cli"), One: one("milestone", "v0.1.x"),
	})
	want := "---\ntitle: Captured\nstate: inbox\ncreated: 2026-12-09\ntags:\n  - spike\n  - \"a: b\"\nsubsystem:\n  - cli\nmilestone: v0.1.x\n---\n\nprompt\n"
	if got != want {
		t.Fatalf("addition =\n%s\nwant\n%s", got, want)
	}
	item, _ := ParseItem([]byte(got), "captured", slots)
	if len(item.Tags) != 2 || item.Tags[1] != "a: b" || item.Slots["milestone"][0] != "v0.1.x" || item.Slots["subsystem"][0] != "cli" || len(item.Diagnostics) != 0 {
		t.Errorf("added fields read back as %+v", item)
	}

	cleared := patched(t, got, FieldEdits{Tags: list(), Many: many("subsystem"), One: one("milestone", "")})
	if cleared != fresh {
		t.Errorf("clearance =\n%s\nwant\n%s", cleared, fresh)
	}

	// a key the file holds is replaced in place; one it lacks goes after
	// the mapping's last entry, before trailing comments and markers.
	const marked = "---\ntitle: A\nmilestone: v1 # target\n# trailing note\n... # end of YAML\n---\nbody\n"
	got = patched(t, marked, FieldEdits{One: map[string]string{"milestone": "v2", "source": "here"}})
	if want := "---\ntitle: A\nmilestone: v2 # target\nsource: here\n# trailing note\n... # end of YAML\n---\nbody\n"; got != want {
		t.Errorf("marked =\n%s\nwant\n%s", got, want)
	}
}

func TestBracketedListStaysEditable(t *testing.T) {
	const raw = "---\ntitle: A\ntags: [spike, docs] # by hand\nkind: story\n---\nbody\n"
	got := patched(t, raw, FieldEdits{Tags: list("spike", "docs", "ui")})
	if want := "---\ntitle: A\ntags: # by hand\n  - spike\n  - docs\n  - ui\nkind: story\n---\nbody\n"; got != want {
		t.Errorf("got\n%s\nwant\n%s", got, want)
	}
	// replacing a commented block list may drop a comment inside it.
	got = patched(t, handAuthored, FieldEdits{Tags: list("spike")})
	if want := strings.Replace(handAuthored, "tags:\n  - spike   # first look\n  # docs came later\n  - docs\n", "tags:\n  - spike\n", 1); got != want {
		t.Errorf("block list =\n%s\nwant\n%s", got, want)
	}
}

func TestCombinedFieldAndBodyEdit(t *testing.T) {
	body := "\nA new prompt.\n\n## why\n\nStill.\n"
	got := patched(t, handAuthored, FieldEdits{Title: str("Retitled: by hand"), Body: str(body)})
	head := strings.Replace(handAuthored[:strings.Index(handAuthored, "---\n\n")+4], "title: Hand authored item", `title: "Retitled: by hand"`, 1)
	if got != head+body {
		t.Errorf("got\n%s\nwant\n%s", got, head+body)
	}
}

func TestNoOpWritesNothing(t *testing.T) {
	const quoted = "---\ntitle: \"A\"\nmilestone: 'v1'\ntags: [a, b]\n---\nbody\n"
	for name, edits := range map[string]FieldEdits{
		"empty request":        {},
		"same values":          {Title: str("A"), One: one("milestone", "v1"), Tags: list("a", "b"), Body: str("body\n")},
		"clearing absent keys": {One: one("source", ""), Many: many("subsystem")},
	} {
		out, changed, err := PatchFields([]byte(quoted), edits, slots)
		if err != nil || changed || string(out) != quoted {
			t.Errorf("%s: %q, %v, %v", name, out, changed, err)
		}
	}
}

// a closing fence at the end of the file gains a newline before a first
// body line, and only then.
func TestBodyAfterAFenceAtEndOfFile(t *testing.T) {
	for _, fence := range []string{"---", "..."} {
		raw := "---\ntitle: A\nstate: inbox\ncreated: 2026-12-09\n" + fence
		got := patched(t, raw, FieldEdits{Body: str("first line\n")})
		if got != raw+"\nfirst line\n" {
			t.Errorf("%s: got %q", fence, got)
		}
		item, body := ParseItem([]byte(got), "a", slots)
		if item.Title != "A" || item.State != model.Inbox || item.Created != "2026-12-09" || len(item.Diagnostics) != 0 || body != "first line\n" {
			t.Errorf("%s: read back %+v, body %q", fence, item, body)
		}
		if out, changed, err := PatchFields([]byte(raw), FieldEdits{Body: str("")}, slots); err != nil || changed || string(out) != raw {
			t.Errorf("%s: empty body = %q, %v, %v", fence, out, changed, err)
		}
	}
}

func TestCRLFStaysCRLF(t *testing.T) {
	const raw = "---\r\ntitle: A\r\nmilestone: v1 # c\r\n---\r\nbody\r\n"
	got := patched(t, raw, FieldEdits{One: one("milestone", "v2"), Tags: list("x")})
	if want := "---\r\ntitle: A\r\nmilestone: v2 # c\r\ntags:\r\n  - x\r\n---\r\nbody\r\n"; got != want {
		t.Errorf("got %q\nwant %q", got, want)
	}
}

func TestRequestValidation(t *testing.T) {
	refused(t, handAuthored, FieldEdits{Title: str("  ")}, "title must not be blank")
}

// a slot is edited only as the project declares it now, a clear included, and
// a refusal takes the rest of the save with it.
func TestSlotEditsNeedTheirDeclaration(t *testing.T) {
	for _, edits := range []FieldEdits{
		{One: one("subsystem", "")}, {One: one("subsystem", "cli")}, {Many: many("milestone")}, {Many: many("milestone", "v1")},
	} {
		edits.Title = str("B")
		refused(t, handAuthored, edits, "declares it the other way")
	}
	refused(t, handAuthored, FieldEdits{Title: str("B"), One: one("x-owner", "")}, "does not declare x-owner")
	refused(t, handAuthored, FieldEdits{One: one("state", "building")}, "does not declare state")
	refused(t, handAuthored, FieldEdits{Many: many("kind")}, "does not declare kind")
}

// a frontmatter that cannot be read as a mapping refuses every structured
// save, a body-only one included.
func TestUnreadableFrontmatterRefusesEverySave(t *testing.T) {
	for name, raw := range map[string]string{
		"broken fence":  "---\ntitle: A\nbody with no closing fence\n",
		"invalid yaml":  "---\ntitle: [unterminated\n---\nbody\n",
		"sequence root": "---\n- a\n- b\n---\nbody\n",
		"anchor":        "---\ntitle: A\nx-pool: &pool [a]\ntags: *pool\n---\nbody\n",
	} {
		t.Run(name, func(t *testing.T) {
			refused(t, raw, FieldEdits{Body: str("new body\n")}, "edit the raw Markdown")
		})
	}
}

func TestMalformedFieldIsRefusedAloneOthersSave(t *testing.T) {
	const raw = "---\ntitle: A\nstate: inbox\ncreated: 2026-12-09\nsubsystem: ui # someday\nmilestone: v1\n---\nbody\n"
	got := patched(t, raw, FieldEdits{Title: str("B")})
	if want := "---\ntitle: B\nstate: inbox\ncreated: 2026-12-09\nsubsystem: ui # someday\nmilestone: v1\n---\nbody\n"; got != want {
		t.Errorf("title only =\n%s\nwant\n%s", got, want)
	}
	refused(t, raw, FieldEdits{Title: str("B"), Many: many("subsystem")}, "subsystem cannot be edited here", "expected a list of strings", "edit the raw Markdown")
	refused(t, raw, FieldEdits{Many: many("subsystem", "ui")}, "subsystem cannot be edited here")
	refused(t, "---\ntitle: A\ntags: {a: b}\n---\n", FieldEdits{Tags: list("a")}, "tags cannot be edited here")
}

// a multiline flow mapping can take a body edit, but no key edit: each key
// sits between the mapping's commas and braces.
func TestFlowMappingTakesBodyEditsOnly(t *testing.T) {
	const raw = "---\n{\n  title: A,\n  state: inbox,\n  milestone: v1,\n  created: 2026-12-02\n}\n---\nbody\n"
	refused(t, raw, FieldEdits{One: one("milestone", "v2"), Body: str("new\n")}, "flow mapping", "milestone", "edit the raw Markdown")
	got := patched(t, raw, FieldEdits{Body: str("new\n")})
	if want := strings.TrimSuffix(raw, "body\n") + "new\n"; got != want {
		t.Errorf("body only =\n%s\nwant\n%s", got, want)
	}
	// a request for what the file already holds changes no key.
	if out, changed, err := PatchFields([]byte(raw), FieldEdits{One: one("milestone", "v1")}, slots); err != nil || changed || string(out) != raw {
		t.Errorf("no-op on a flow mapping = %q, %v, %v", out, changed, err)
	}
}

// removing the milestone line would hand the blank line below it to the
// `|+` scalar above, so the clear is refused rather than change source.
func TestClearThatWouldChangeANeighborIsRefused(t *testing.T) {
	const raw = "---\ntitle: A\nsource: |+\n  kept\nmilestone: v0.1.x\n\n---\nbody\n"
	refused(t, raw, FieldEdits{One: one("milestone", "")}, "would also change source", "edit the raw Markdown")
	// with no blank line to absorb, the same clear is safe.
	const tight = "---\ntitle: A\nsource: |+\n  kept\nmilestone: v0.1.x\n---\nbody\n"
	got := patched(t, tight, FieldEdits{One: one("milestone", "")})
	if want := "---\ntitle: A\nsource: |+\n  kept\n---\nbody\n"; got != want {
		t.Errorf("got %q", got)
	}
	if item, _ := ParseItem([]byte(got), "a", slots); item.Slots["source"][0] != "kept\n" || item.Slots["milestone"] != nil {
		t.Errorf("read back %+v", item)
	}
}

func TestDuplicateKeyIsRefused(t *testing.T) {
	refused(t, "---\ntitle: A\ntitle: B\n---\n", FieldEdits{Title: str("C")}, "duplicate key: title", "edit the raw Markdown")
}
