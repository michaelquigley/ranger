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
	if !slices.Equal(item.Diagnostics, []string{`invalid since date: "2026-11-31"`, `invalid blocked_on target: ""`}) {
		t.Errorf("diagnostics = %v", item.Diagnostics)
	}
	if len(item.Log) != 1 || item.Log[0].Note != "journal entry" || len(item.BlockedOn) != 1 ||
		item.BlockedOn[0].Slug != "dependency" || !slices.Equal(item.Needs, []string{"review"}) ||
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
	count, targets := scanBody(body, "current")
	if count != (model.Checklist{Open: 2, Total: 3}) || !slices.Equal(targets, []string{"first", "second", "third"}) {
		t.Errorf("checklist = %+v, targets = %v", count, targets)
	}
}
