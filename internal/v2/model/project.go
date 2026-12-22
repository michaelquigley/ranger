package model

import (
	"cmp"
	"maps"
	"slices"

	"github.com/michaelquigley/ranger/internal/slug"
)

type ViewName string

const (
	Roadmap ViewName = "roadmap"
	Queue   ViewName = "queue"
)

// OrderEntry is one line of the shared order: a slug and its one-based line.
type OrderEntry struct {
	Slug string
	Line int
}

type Lane struct {
	State State
	Items []string
}

// viewLaneOrder is each view's lane order. the roadmap is a board whose
// lanes are columns in lifecycle order. the queue is a table read top
// down, with work awaiting evaluation first and untriaged capture last.
var viewLaneOrder = map[ViewName][]State{
	Roadmap: {Inbox, Horizon, Pending, Building, Evaluating},
	Queue:   {Evaluating, Building, Pending, Horizon, Inbox},
}

type FlagKind string

const (
	Malformed        FlagKind = "malformed"
	SlugMismatch     FlagKind = "slug-mismatch"
	StillBuilding    FlagKind = "still-building"
	MissingLink      FlagKind = "missing-link"
	MissingOrderItem FlagKind = "missing-order-item"
	MissingStage     FlagKind = "missing-stage"
	UnlistedStage    FlagKind = "unlisted-stage"
	UnreadablePlan   FlagKind = "unreadable-plan"
	UnreadableStage  FlagKind = "unreadable-stage"
)

// Flag belongs to an item, or, with Item empty, to a line of the order file.
type Flag struct {
	Kind       FlagKind
	Item       string
	Line       int
	Target     string
	Relation   Relation
	Diagnostic string
}

type ItemSummary struct {
	Progress Progress
	LinksOut []Link
	LinksIn  []Link
	Needs    []Need
	Flags    []Flag
}

type Project struct {
	Roadmap []Lane
	Queue   []Lane
	Items   map[string]*ItemSummary
	Needs   []Need
	Flags   []Flag
}

// Lane returns the slugs in state's lane, in the order every view shows them.
func (p *Project) Lane(state State) []string {
	for _, lane := range p.Roadmap {
		if lane.State == state {
			return lane.Items
		}
	}
	return nil
}

// ComputeProject orders the whole collection once, arranges the lanes for
// each view, and builds the item summaries and project-wide lists from the
// same facts. an order that is absent or cannot be read has no entries, and
// every lane then runs by date.
func ComputeProject(items map[string]Item, directories map[string]bool, order []OrderEntry) Project {
	project := Project{Items: make(map[string]*ItemSummary, len(items))}
	slugs := slices.Sorted(maps.Keys(items))
	stageNames := make(map[string][]string, len(slugs))
	for _, slug := range slugs {
		stageNames[slug] = itemStageNames(items[slug])
		project.Items[slug] = &ItemSummary{Needs: itemNeeds(slug, items[slug], stageNames[slug])}
	}

	lanes := project.computeLanes(items, slugs, order)
	project.Roadmap = arrange(Roadmap, lanes)
	project.Queue = arrange(Queue, lanes)

	for _, slug := range slugs {
		item := items[slug]
		summary := project.Items[slug]
		project.Needs = append(project.Needs, summary.Needs...)
		if item.Lane() == Building {
			summary.Progress = BuildingProgress(item)
		}
		project.classifyItem(slug, item, stageNames[slug])
		for _, link := range itemLinks(slug, item, items, directories) {
			summary.LinksOut = append(summary.LinksOut, link)
			if link.Target.Project != "" {
				continue
			}
			if target := project.Items[link.Target.Slug]; target != nil {
				target.LinksIn = append(target.LinksIn, link)
			} else {
				project.flag(Flag{Kind: MissingLink, Item: slug, Target: link.Target.Slug, Relation: link.Relation})
			}
		}
	}
	return project
}

// computeLanes puts every item in its state's lane. ranked items lead, by
// their first line in the order. the rest follow by date: the oldest
// capture first before Building, the newest arrival first from there on.
func (p *Project) computeLanes(items map[string]Item, slugs []string, order []OrderEntry) map[State][]string {
	ranks := map[string]int{}
	for i, entry := range order {
		if _, exists := items[entry.Slug]; !exists {
			p.flag(Flag{Kind: MissingOrderItem, Line: entry.Line, Target: entry.Slug})
			continue
		}
		if _, ranked := ranks[entry.Slug]; !ranked {
			ranks[entry.Slug] = i
		}
	}
	lanes := map[State][]string{}
	for _, slug := range slugs {
		state := items[slug].Lane()
		lanes[state] = append(lanes[state], slug)
	}
	for state, lane := range lanes {
		slices.SortFunc(lane, func(a, b string) int {
			rankA, rankedA := ranks[a]
			rankB, rankedB := ranks[b]
			switch {
			case rankedA && rankedB:
				return cmp.Compare(rankA, rankB)
			case rankedA:
				return -1
			case rankedB:
				return 1
			case state == Building || state == Evaluating:
				return dateOrder(items[a].Since, items[b].Since, a, b, true)
			default:
				return dateOrder(items[a].Created, items[b].Created, a, b, false)
			}
		})
	}
	return lanes
}

// arrange lists the lanes in one view's order, empty ones included.
func arrange(name ViewName, lanes map[State][]string) []Lane {
	order := viewLaneOrder[name]
	out := make([]Lane, 0, len(order))
	for _, state := range order {
		out = append(out, Lane{State: state, Items: lanes[state]})
	}
	return out
}

func dateOrder(a, b, slugA, slugB string, newestFirst bool) int {
	switch {
	case a == b:
		return cmp.Compare(slugA, slugB)
	case a == "":
		return 1
	case b == "":
		return -1
	case newestFirst:
		return cmp.Compare(b, a)
	default:
		return cmp.Compare(a, b)
	}
}

func itemStageNames(item Item) []string {
	var names []string
	if item.Plan != nil {
		for _, name := range item.Plan.Stages {
			if !slices.Contains(names, name) {
				names = append(names, name)
			}
		}
	}
	for _, name := range slices.Sorted(maps.Keys(item.Stages)) {
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	return names
}

func (p *Project) classifyItem(itemName string, item Item, stages []string) {
	for _, diagnostic := range item.Diagnostics {
		p.flag(Flag{Kind: Malformed, Item: itemName, Diagnostic: diagnostic})
	}
	if expected := slug.FromTitle(item.Title); item.TitleOK && expected != "" && expected != itemName {
		p.flag(Flag{Kind: SlugMismatch, Item: itemName, Target: expected})
	}
	if p.Items[itemName].Progress.Position == Complete {
		p.flag(Flag{Kind: StillBuilding, Item: itemName})
	}
	if item.PlanError != "" {
		p.flag(Flag{Kind: UnreadablePlan, Item: itemName, Diagnostic: item.PlanError})
	}
	for _, name := range stages {
		stage, exists := item.Stages[name]
		switch {
		case !exists:
			p.flag(Flag{Kind: MissingStage, Item: itemName, Target: name})
		case item.PlanError == "" && (item.Plan == nil || !slices.Contains(item.Plan.Stages, name)):
			p.flag(Flag{Kind: UnlistedStage, Item: itemName, Target: name})
		}
		if stage.Error != "" {
			p.flag(Flag{Kind: UnreadableStage, Item: itemName, Target: name, Diagnostic: stage.Error})
		}
	}
}

func (p *Project) flag(flag Flag) {
	p.Flags = append(p.Flags, flag)
	if flag.Item != "" {
		summary := p.Items[flag.Item]
		summary.Flags = append(summary.Flags, flag)
	}
}

func itemLinks(slug string, item Item, items map[string]Item, directories map[string]bool) []Link {
	var links []Link
	for _, group := range []struct {
		relation Relation
		targets  []Target
	}{
		{Includes, item.Includes},
		{Requires, item.Requires},
		{BlockedOn, item.BlockedOn},
	} {
		for _, target := range group.targets {
			links = append(links, Link{From: slug, Relation: group.relation, Target: target})
		}
	}
	for _, target := range item.BodyTargets {
		if _, itemExists := items[target]; itemExists || !directories[target] {
			links = append(links, Link{From: slug, Relation: BodyLink, Target: Target{Slug: target}})
		}
	}
	return links
}
