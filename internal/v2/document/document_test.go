package document

import (
	"slices"
	"strings"
	"testing"

	"github.com/michaelquigley/ranger/internal/v2/model"
)

func TestItemFieldsValidateIndependently(t *testing.T) {
	raw := []byte(`---
title: A story
state: pending
created: 2026-11-24
since: 2026-11-31
kind: unclaimed
tags: [spike]
subsystem: [viewer]
source: ../readme.md
milestone: beta
log:
  - stamp: 2026-11-24
    note: journal entry
blocked_on: ["", dependency]
requires: 3
needs: [review]
unknown: ignored
unknown: still ignored
---

A body.
`)
	item, body := ParseItem(raw, "a-story", slots)
	if item.Lane() != model.Pending || !item.TitleOK || item.Title != "A story" ||
		item.Created != "2026-11-24" || item.Since != "" {
		t.Errorf("item = %+v", item)
	}
	if !slices.Equal(item.Diagnostics, []string{`invalid since date: "2026-11-31"`}) {
		t.Errorf("diagnostics = %v", item.Diagnostics)
	}
	if len(item.Log) != 1 || item.Log[0].Note != "journal entry" || !slices.Equal(item.Needs, []string{"review"}) ||
		!slices.Equal(item.Tags, []string{"spike"}) || !slices.Equal(item.Slots["subsystem"], []string{"viewer"}) ||
		item.Slots["source"][0] != "../readme.md" || item.Slots["milestone"][0] != "beta" || len(item.Slots) != 3 {
		t.Errorf("optional fields = %+v", item)
	}
	if body != "\nA body.\n" {
		t.Errorf("body = %q", body)
	}
	for _, state := range []string{"state: researching\n", "state: building\nstate: pending\n", "state: [building]\n"} {
		item, _ := ParseItem([]byte("---\ntitle: Valid\n"+state+"created: 2026-11-24\n---\n"), "valid", slots)
		if item.Lane() != model.Inbox || !item.TitleOK || len(item.Diagnostics) != 1 {
			t.Errorf("bad state %q: item = %+v", state, item)
		}
	}
}

func TestOrderFormsAndLineNumbers(t *testing.T) {
	order, err := ParseOrder([]byte("# ranked\n- first\n\n- second # hold\n"))
	want := []model.OrderEntry{{Slug: "first", Line: 2}, {Slug: "second", Line: 4}}
	if err != nil || order.Flow || !slices.Equal(order.Entries, want) {
		t.Fatalf("block order = %+v, error = %v", order, err)
	}
	order, err = ParseOrder([]byte("# ranked\n[first, second]\n"))
	want = []model.OrderEntry{{Slug: "first", Line: 2}, {Slug: "second", Line: 2}}
	if err != nil || !order.Flow || !slices.Equal(order.Entries, want) {
		t.Errorf("flow order = %+v, error = %v", order, err)
	}
	for _, raw := range []string{"", "\n# empty\n"} {
		if order, err := ParseOrder([]byte(raw)); err != nil || len(order.Entries) > 0 {
			t.Errorf("empty order = %+v, error = %v", order, err)
		}
	}
	for _, raw := range []string{"key: value", "-\n", "- [nested]\n", "- folded\n  item\n"} {
		if _, err := ParseOrder([]byte(raw)); err == nil {
			t.Errorf("parsed invalid order %q", raw)
		}
	}
}

func TestPlanAndStageValidation(t *testing.T) {
	plan, err := ParsePlan([]byte("# Plan without frontmatter\n"))
	if err != nil || plan.Mercurius != "" || len(plan.Stages) > 0 {
		t.Fatalf("body-only plan = %+v, error = %v", plan, err)
	}
	if _, err := ParsePlan([]byte("---\nstages: [\n---\n")); err == nil {
		t.Error("invalid plan parsed")
	}
	for _, facts := range []string{"status: derived", "accepted: 2026-11-31", "status: started\nstatus: built"} {
		if _, err := ParseStage([]byte("---\n" + facts + "\n---\n")); err == nil {
			t.Errorf("invalid stage parsed: %q", facts)
		}
	}
	stage, err := ParseStage([]byte("---\ntitle: Stage\nstatus: built\naccepted: 2026-11-24\n---\n"))
	if err != nil || stage.Title != "Stage" || stage.Status != model.Built || stage.Accepted != "2026-11-24" {
		t.Errorf("stage = %+v, error = %v", stage, err)
	}
}

func TestBodyUsesRelativeInlineLinks(t *testing.T) {
	body := strings.Join([]string{
		"1. [ ] open", "+ [x] done",
		"~~~", "## ignored heading", "- [ ] ignored", "[ignored](../fenced/index.md)", "~~~",
		"3) [ ] still in prompt",
		"`[code](../inline-code/index.md)` and `prose`",
		"[label with `code`](../first/index.md#heading) and [second](../second/design.md)",
		"![image](../image/file.png) [reference][ref] [ref]: ../ref/index.md",
		"[absolute](/docs/future/abs/index.md) [web](https://example.com/docs/future/web/index.md)",
		"[outside](../../outside/index.md) [same](../current/index.md) [hidden](../.ranger/queue.yaml)",
		"## supporting notes", "- [ ] ignored checkbox, [included link](../third/)",
	}, "\n")
	tasks, targets := scanBody(body, "current")
	if len(tasks) != 3 || tasks[0].Checked || !tasks[1].Checked || tasks[2].Checked || !slices.Equal(targets, []string{"first", "second", "third"}) {
		t.Errorf("tasks = %+v, targets = %v", tasks, targets)
	}
}

// the tasks are the prompt's own boxes, wherever Markdown puts one, and none
// of the text that only looks like one. each is a line of the file and the
// byte between its brackets.
func TestTasks(t *testing.T) {
	const front = "---\ntitle: t\nstate: inbox\ncreated: 2026-12-23\n---\n"
	for _, tt := range []struct {
		name string
		body []string
		want []int // lines of the body
	}{
		{"groups with prose between", []string{"- [ ] same", "", "prose", "", "- [x] same"}, []int{1, 5}},
		{"every marker", []string{"* [ ] a", "+ [X] b", "", "1. [ ] c", "2) [ ] d"}, []int{1, 2, 4, 5}},
		{"nested four under a bullet", []string{"- [ ] a", "    - [ ] b", "        - [ ] c"}, []int{1, 2, 3}},
		{"nested with tabs", []string{"-\t[ ] a", "\t- [ ] b"}, []int{1, 2}},
		{"nested after a blank line", []string{"1. [ ] a", "", "   - [ ] b"}, []int{1, 3}},
		{"nested after a lazy line", []string{"- [ ] a", "goes on", "  - [ ] b"}, []int{1, 3}},
		{"two markers on one line", []string{"- - [ ] a", "    - [ ] b"}, []int{1, 2}},
		{"indented code", []string{"    - [ ] code", "", "- [ ] a"}, []int{3}},
		{"code inside an item", []string{"- a", "", "      - [ ] code", "- [ ] b"}, []int{4}},
		{"code after the list", []string{"- [ ] a", "", "prose", "", "    - [ ] code"}, []int{1}},
		{"code after a rule", []string{"* * *", "", "    - [ ] code"}, nil},
		{"code opening an item", []string{"-      - [ ] code"}, nil},
		{"an indented fence is code", []string{"    ```", "", "- [ ] a"}, []int{3}},
		{"a fence", []string{"```", "- [ ] code", "```", "- [ ] a"}, []int{4}},
		{"a fence with an indented run in it", []string{"```", "    ```", "- [ ] code", "```", "- [ ] a"}, []int{5}},
		{"a fence closed inside an item", []string{"- a", "", "  ```", "      ```", "  - [ ] code", "    ```", "  - [ ] b"}, []int{7}},
		{"a fence opening an item", []string{"- ```", "  - [ ] code", "  ```", "- [ ] a"}, []int{4}},
		{"a fence its item ends", []string{"- ```", "  - [ ] code", "- [ ] a"}, []int{3}},
		{"a comment", []string{"<!-- later", "- [ ] hidden", "-->", "- [ ] a"}, []int{4}},
		{"a comment on one line", []string{"<!-- later -->", "- [ ] a"}, []int{2}},
		{"more of a paragraph", []string{"see", "    - [ ] text", "2. [ ] text"}, nil},
		{"no text of its own", []string{"- [ ]", "- [ ] ", "- [ ]text", "- [-] a", "[ ] a"}, nil},
		{"a bare CR", []string{"intro\r## notes", "", "- [ ] a"}, nil},
		{"a quotation", []string{"> - [ ] a"}, nil},
		{"supporting notes", []string{"- [ ] a", "### still the prompt", "- [ ] b", "## notes", "- [ ] c"}, []int{1, 3}},
	} {
		for _, eol := range []string{"\n", "\r\n"} {
			raw := strings.ReplaceAll(front+strings.Join(tt.body, "\n"), "\n", eol)
			item, _ := ParseItem([]byte(raw), "t", model.Vocabulary{})
			var got []int
			for _, task := range item.Tasks {
				got = append(got, task.Line-5)
				if raw[task.Offset-1] != '[' || raw[task.Offset+1] != ']' || task.Checked != (raw[task.Offset] != ' ') || strings.Count(raw[:task.Offset], "\n") != task.Line-1 {
					t.Errorf("%s, %q: %+v is not a box", tt.name, eol, task)
				}
			}
			if !slices.Equal(got, tt.want) {
				t.Errorf("%s, %q: tasks on %v, want %v", tt.name, eol, got, tt.want)
			}
		}
	}
}
