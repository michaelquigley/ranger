package model

import (
	"slices"
	"testing"
)

func ranked(names ...string) []OrderEntry {
	var order []OrderEntry
	for i, name := range names {
		order = append(order, OrderEntry{Slug: name, Line: i + 1})
	}
	return order
}

// every item is in both views, in the same relative order: ranked items
// first by their first line, then the rest by date and slug.
func TestLaneOrder(t *testing.T) {
	items := map[string]Item{
		"inbox-later":      {State: Inbox, Created: "2026-11-02"},
		"inbox-a":          {State: Inbox, Created: "2026-11-01"},
		"inbox-malformed":  {Created: "2026-11-01", Diagnostics: []string{"state: unknown"}},
		"inbox-undated":    {},
		"inbox-ranked":     {State: Inbox, Created: "2026-11-30"},
		"horizon-a":        {State: Horizon, Created: "2026-11-02", Since: "2026-11-30"},
		"horizon-b":        {State: Horizon, Created: "2026-11-01"},
		"horizon-undated":  {State: Horizon},
		"pending-a":        {State: Pending, Created: "2026-11-01"},
		"pending-b":        {State: Pending, Created: "2026-11-01"},
		"pending-c":        {State: Pending, Created: "2026-11-01"},
		"pending-ranked":   {State: Pending},
		"building-a":       {State: Building, Since: "2026-11-04"},
		"building-z":       {State: Building, Since: "2026-11-04"},
		"building-old":     {State: Building, Since: "2026-11-02"},
		"building-undated": {State: Building},
		"evaluating-new":   {State: Evaluating, Since: "2026-11-07"},
		// a request for attention or a stage awaiting acceptance leaves the
		// order alone.
		"building-asks":    {State: Building, Since: "2026-11-01", Needs: []string{"look at this"}},
		"evaluating-built": {State: Evaluating, Since: "2026-10-01", Stages: map[string]Stage{"s": {Status: Built}}},
	}
	byDate := map[State][]string{
		Inbox:      {"inbox-a", "inbox-malformed", "inbox-later", "inbox-ranked", "inbox-undated"},
		Horizon:    {"horizon-b", "horizon-a", "horizon-undated"},
		Pending:    {"pending-a", "pending-b", "pending-c", "pending-ranked"},
		Building:   {"building-a", "building-z", "building-old", "building-asks", "building-undated"},
		Evaluating: {"evaluating-new", "evaluating-built"},
	}
	for _, tt := range []struct {
		name  string
		order []OrderEntry
		want  map[State][]string
	}{
		{"no order", nil, byDate},
		{"partial order", ranked("pending-ranked", "building-undated", "inbox-ranked", "pending-b", "pending-ranked"), map[State][]string{
			Inbox:      {"inbox-ranked", "inbox-a", "inbox-malformed", "inbox-later", "inbox-undated"},
			Horizon:    byDate[Horizon],
			Pending:    {"pending-ranked", "pending-b", "pending-a", "pending-c"},
			Building:   {"building-undated", "building-a", "building-z", "building-old", "building-asks"},
			Evaluating: byDate[Evaluating],
		}},
	} {
		project := ComputeProject(items, nil, tt.order)
		for _, view := range []struct {
			name   ViewName
			lanes  []Lane
			states []State
		}{
			{Roadmap, project.Roadmap, []State{Inbox, Horizon, Pending, Building, Evaluating}},
			{Queue, project.Queue, []State{Evaluating, Building, Pending, Horizon, Inbox}},
		} {
			t.Run(tt.name+"/"+string(view.name), func(t *testing.T) {
				if len(view.lanes) != len(view.states) {
					t.Fatalf("lanes = %v", view.lanes)
				}
				for i, lane := range view.lanes {
					if lane.State != view.states[i] || !slices.Equal(lane.Items, tt.want[lane.State]) {
						t.Errorf("lane %d = %v, want %s %v", i, lane, view.states[i], tt.want[lane.State])
					}
				}
			})
		}
		if len(project.Needs) != 2 {
			t.Errorf("%s: needs = %+v", tt.name, project.Needs)
		}
	}
}

func TestProjectFlagsAndNeeds(t *testing.T) {
	items := map[string]Item{
		"origin": {
			State: Building, Title: "changed title", TitleOK: true,
			Diagnostics: []string{"invalid kind"}, HasDesign: true,
			Plan: &Plan{Stages: []string{"main", "missing", "broken"}},
			Stages: map[string]Stage{
				"main":   {Title: "Main", Status: Built, Needs: []string{"audition"}},
				"extra":  {Needs: []string{"a request from an unlisted stage"}},
				"broken": {Error: "invalid date", Status: Built},
			},
			Needs:       []string{"choose a direction"},
			Includes:    []Target{{Slug: "target"}},
			Requires:    []Target{{Project: "other", Slug: "gone"}},
			BlockedOn:   []Target{{Slug: "gone"}},
			BodyTargets: []string{"target", "gone", "notes"},
		},
		"target": {},
		"done": {
			State: Building, Plan: &Plan{Stages: []string{"last"}},
			Stages: map[string]Stage{"last": {Accepted: "2026-11-24", Status: Built}},
		},
		"bad-plan": {State: Building, PlanError: "invalid YAML"},
	}
	order := []OrderEntry{{Slug: "gone", Line: 2}, {Slug: "origin", Line: 3}, {Slug: "done", Line: 4}}
	project := ComputeProject(items, map[string]bool{"notes": true}, order)
	var gotKinds []FlagKind
	for _, flag := range project.Flags {
		gotKinds = append(gotKinds, flag.Kind)
	}
	wantKinds := []FlagKind{MissingOrderItem, UnreadablePlan, StillBuilding,
		Malformed, SlugMismatch, MissingStage, UnreadableStage, UnlistedStage, MissingLink, MissingLink}
	if !slices.Equal(gotKinds, wantKinds) {
		t.Errorf("flags = %+v, want kinds %v", project.Flags, wantKinds)
	}
	if project.Flags[0] != (Flag{Kind: MissingOrderItem, Line: 2, Target: "gone"}) {
		t.Errorf("order flag = %+v", project.Flags[0])
	}

	wantLinks := []Link{
		{From: "origin", Relation: Includes, Target: Target{Slug: "target"}},
		{From: "origin", Relation: BodyLink, Target: Target{Slug: "target"}},
	}
	if links := project.Items["target"].LinksIn; !slices.Equal(links, wantLinks) {
		t.Errorf("incoming links = %+v", links)
	}
	linksOut := project.Items["origin"].LinksOut
	if len(linksOut) != 5 || linksOut[1].Target.String() != "other:gone" {
		t.Errorf("outgoing links = %+v", linksOut)
	}
	wantNeeds := []Need{
		{Item: "origin", Request: "choose a direction"},
		{Item: "origin", Stage: "main", Request: "audition"},
		{Item: "origin", Stage: "main", Acceptance: true},
		{Item: "origin", Stage: "extra", Request: "a request from an unlisted stage"},
	}
	if !slices.Equal(project.Needs, wantNeeds) || !slices.Equal(project.Items["origin"].Needs, wantNeeds) {
		t.Errorf("needs = %+v", project.Needs)
	}
}
